import type Anthropic from "@anthropic-ai/sdk";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { SETTINGS_SK, sortKeys } from "../db/keys";
import { AREA_KINDS, type AreaKind, activeAreas, assertAtMostOneWorkArea } from "../lib/areas";
import { deletePersonalProject } from "../lib/personal-projects";
import { listSharedProjects } from "../lib/shared-projects";
import { spaceAccess } from "../lib/space-access";
import { type Space, type SpaceAccess, type SpaceKind, deleteSpaceContent, spaceFrom } from "../lib/spaces";
import { createWorkspace, deleteWorkspace, listWorkspaces } from "../lib/workspaces";
import type { Account } from "../auth/account";
import { conflict } from "../http/errors";
import type { StoredAction } from "../lib/chats";
import { type ActionContext, ToolInputError, addProject, asToolInput, record } from "./actions";
import { AREA_INSTRUCTIONS, areaReach } from "./area";
import { type SpaceContext, spaceContext } from "./context";

/**
 * Home (HOME.md): the person's own space, whose manager works across all
 * of theirs. It sees every Area, project and Workspace, makes Areas and
 * projects, and runs the space manager's tools in whichever space it names.
 */

export const HOME_INSTRUCTIONS = `This is the person's Home: their own private space, above all the others. Their notes here can hold personal things, so keep anything personal in Home's own documents, and put only what belongs to a shared space into it.

From Home you work across everything they have:
- The context lists their life Areas, projects, Workspaces (with their Projects) and priority levels, each with the id the tools take.
- Every space tool takes a space: "home" for Home itself, or "area:<id>", "project:<id>", "workspace:<id>". Call open_space to see what a space holds before changing it.
- If something the notes need doesn't exist yet, make it, then file into it: add_area for a life Area, add_personal_project for a personal project (under an Area when one fits), add_workspace for a company or group, add_project for a Project in one of their Workspaces. Check the lists first and match similar names ("PIN" is "PIN project"), so you never make a second one of something that's there.
- When notes mention work for a Workspace's Project, file it there (tasks, tracker rows, a note with what's relevant to it). Keep the full notes, and anything private, in Home.
- The person approves changes outside Home before they happen: making an Area, project or Workspace always waits for their OK, and so does any change in a Workspace or its Projects, or in an Area they haven't allowed. A tool tells you when something is waiting; carry on as if it will happen.
- Say at the end what you did and what's waiting for their OK.`;

/** Whether a space's manager works across other spaces too: Home's across everything, an Area's across what's filed under it. */
export const reaches = (space: Space): boolean => space.kind === "home" || space.kind === "area";

/** The instructions added for a manager that reaches other spaces. */
export function reachInstructions(space: Space): string | undefined {
  return space.kind === "home" ? HOME_INSTRUCTIONS : space.kind === "area" ? AREA_INSTRUCTIONS : undefined;
}

const SPACE = {
  home: { type: "string", description: '"home", or "area:<id>", "project:<id>" or "workspace:<id>" from the context.' },
  area: { type: "string", description: 'Leave out for this Area; "project:<id>" or "workspace:<id>" from the context\'s filed list for one filed under it.' },
} as const;

/** An Area's own tools: looking into a space, and a new project filed under the Area. */
const AREA_TOOLS = new Set(["open_space", "add_personal_project"]);

/** Home's own tools; the space manager's tools are added with a space argument. */
const OWN_TOOLS: Anthropic.Tool[] = [
  {
    name: "open_space",
    description: "What a space holds: its documents (with ids), open tasks (with ids), people and, for a Workspace, its Projects.",
    input_schema: { type: "object", properties: { space: SPACE }, required: ["space"] },
  },
  {
    name: "add_area",
    description: "Makes a life Area, like Health or My MBA. At most one Area can be the work kind.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        kind: { type: "string", enum: [...AREA_KINDS], description: "life (the default), work, or project." },
        priority_level_id: { type: "string", description: "The Area's default priority level, from the context's priority levels." },
      },
      required: ["name", "priority_level_id"],
    },
  },
  {
    name: "add_personal_project",
    description: "Makes a personal project, optionally filed under one of the person's Areas. Returns its id for space tools (project:<id>).",
    input_schema: {
      type: "object",
      properties: { name: { type: "string" }, area_id: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "add_workspace",
    description: "Makes a Workspace (a company or group whose people share its Projects), with the person as its owner. Returns its id.",
    input_schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  {
    name: "add_project",
    description: "Makes a Project in one of the person's Workspaces (they must be a member or owner there). Returns its id.",
    input_schema: { type: "object", properties: { workspace_id: { type: "string" }, name: { type: "string" } }, required: ["workspace_id", "name"] },
  },
];

/** Home's or an Area's tools: its own, and the space manager's, each taking the space it works in. */
export function reachingTools(kind: "home" | "area", spaceTools: Anthropic.Tool[]): Anthropic.Tool[] {
  const inSpace = spaceTools
    .filter((tool) => tool.name !== "add_project")
    .map((tool) => ({
      ...tool,
      input_schema: {
        ...tool.input_schema,
        properties: { space: SPACE[kind], ...(tool.input_schema.properties as Record<string, unknown>) },
        // An Area's tools work in the Area itself when no space is named.
        required: [...(kind === "home" ? ["space"] : []), ...((tool.input_schema.required as string[] | undefined) ?? [])],
      },
    }));
  if (kind === "home") return [...OWN_TOOLS, ...inSpace];
  const own = OWN_TOOLS.filter((tool) => AREA_TOOLS.has(tool.name)).map((tool) =>
    tool.name === "add_personal_project"
      ? { ...tool, description: "Makes a personal project filed under this Area. Returns its id for space tools (project:<id>).", input_schema: { type: "object" as const, properties: { name: { type: "string" } }, required: ["name"] } }
      : tool,
  );
  return [...own, ...inSpace];
}

function text(input: Record<string, unknown>, name: string, required = false): string | undefined {
  const value = input[name];
  if (value === undefined || value === null || value === "") {
    if (required) throw new ToolInputError(`${name} is required`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`${name} must be text`);
  return value.trim();
}

/**
 * The space a Home or Area tool names. An Area's tools work in the Area
 * when none is named, and reach only what's filed under it (`areaReach`).
 */
export async function namedSpace(home: Space, input: Record<string, unknown>): Promise<SpaceAccess> {
  const named = text(input, "space", home.kind === "home") ?? `area:${home.id}`;
  if (named === "home" && home.kind === "home") return { space: home, role: "owner" };
  const match = /^(area|project|workspace):(.+)$/.exec(named);
  if (!match) throw new ToolInputError(home.kind === "home" ? 'space must be "home", "area:<id>", "project:<id>" or "workspace:<id>"' : 'space must be "area:<id>", "project:<id>" or "workspace:<id>"');
  if (home.kind === "area") {
    if (match[1] === "area" && match[2] === home.id) return { space: home, role: "owner" };
    const reached = await areaReach(home.ownerId as string, home.id);
    if (!reached.some((each) => each.kind === match[1] && each.id === match[2])) throw new ToolInputError("That isn't filed under this Area, or the person's role there doesn't include the manager");
  }
  // Each tool then checks its section against the person's role there (PERMISSIONS.md).
  return asToolInput(() => spaceAccess(home.ownerId as string, match[1] as SpaceKind, match[2], "settings:view"));
}

export async function addArea(actions: ActionContext, input: Record<string, unknown>, id: string): Promise<string> {
  const userId = actions.space.ownerId as string;
  const name = text(input, "name", true)!;
  const kind = (text(input, "kind") ?? "life") as AreaKind;
  if (!AREA_KINDS.includes(kind)) throw new ToolInputError(`kind must be one of ${AREA_KINDS.join(", ")}`);
  const levelId = text(input, "priority_level_id", true)!;
  if (!(await getItem(userPk(userId), sortKeys.priorityLevel.for(levelId)))) throw new ToolInputError("priority_level_id must be one of the context's priority levels");
  const areas = await queryByPk(userPk(userId), sortKeys.area.prefix);
  if (areas.some((area) => (area.name as string).toLowerCase() === name.toLowerCase())) throw new ToolInputError(`There's already an Area called ${name}`);
  if (kind === "work" && areas.some((area) => area.kind === "work")) throw new ToolInputError("There's already a work Area");
  await putItem({ pk: userPk(userId), sk: sortKeys.area.for(id), type: "AREA", name, kind, defaultPriorityLevelId: levelId });
  record(actions, { kind: "area", fields: { name }, resultId: id });
  return `Made the Area "${name}" (area:${id}).`;
}

export async function addPersonalProject(actions: ActionContext, input: Record<string, unknown>, id: string): Promise<string> {
  const userId = actions.space.ownerId as string;
  const name = text(input, "name", true)!;
  const areaId = text(input, "area_id");
  if (areaId && !(await getItem(userPk(userId), sortKeys.area.for(areaId)))) throw new ToolInputError("area_id must be one of the person's Areas");
  if (areaId) await asToolInput(() => assertAtMostOneWorkArea(userId, [areaId]));
  const projects = await queryByPk(userPk(userId), sortKeys.project.prefix);
  if (projects.some((project) => (project.name as string).toLowerCase() === name.toLowerCase())) throw new ToolInputError(`There's already a project called ${name}`);
  await putItem({ pk: userPk(userId), sk: sortKeys.project.for(id), type: "PROJECT", name, areaIds: areaId ? [areaId] : [] });
  record(actions, { kind: "project", fields: { name, personal: 1 }, resultId: id });
  return `Made the personal project "${name}" (project:${id}).`;
}

/** A Project in one of the person's Workspaces, made as the Workspace's own manager would. */
export async function addWorkspaceProject(actions: ActionContext, input: Record<string, unknown>, id: string): Promise<string> {
  const { space: workspace, role } = await namedSpace(actions.space, { space: `workspace:${text(input, "workspace_id", true)}` });
  const inWorkspace: ActionContext = { ...actions, space: workspace, role, context: await spaceContext(workspace, today(), [actions.askedBy]), actions: [] };
  const name = text(input, "name", true)!;
  await addProject(inWorkspace, name, id);
  actions.actions.push(...inWorkspace.actions.map((action) => ({ ...action, where: `workspace:${workspace.id}`, whereName: inWorkspace.context.name })));
  return `Made the Project "${name}" in that Workspace (project:${id}).`;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The person's email and name, kept on their settings each time they ask
 * Home's manager something: a new Workspace's member list needs them, and
 * the reply runs without their sign-in.
 */
export async function rememberAccount(userId: string, account: Account): Promise<void> {
  const settings = await getItem(userPk(userId), SETTINGS_SK);
  await putItem({ ...settings, pk: userPk(userId), sk: SETTINGS_SK, type: "SETTINGS", accountEmail: account.email, accountName: account.displayName ?? undefined });
}

export async function addWorkspace(actions: ActionContext, input: Record<string, unknown>, id: string): Promise<string> {
  const userId = actions.space.ownerId as string;
  const name = text(input, "name", true)!;
  if ((await listWorkspaces(userId)).some((workspace) => String(workspace.name).toLowerCase() === name.toLowerCase())) throw new ToolInputError(`There's already a Workspace called ${name}`);
  const settings = await getItem(userPk(userId), SETTINGS_SK);
  const email = settings?.accountEmail as string | undefined;
  if (!email) throw new ToolInputError("Can't make a Workspace yet: ask the person to send their message again");
  const workspace = await createWorkspace(name, userId, { email, displayName: (settings?.accountName as string | undefined) ?? null }, id);
  record(actions, { kind: "workspace", fields: { name }, resultId: workspace.id });
  return `Made the Workspace "${name}" (workspace:${workspace.id}).`;
}

/** An Area Home's manager made goes again, but only while nothing's filed under it. */
export async function undoArea(userId: string, areaId: string): Promise<void> {
  const inArea = (item: TableItem) => ((item.areaIds as string[] | undefined) ?? []).includes(areaId);
  const pk = userPk(userId);
  const [tasks, projects, memberships] = await Promise.all([queryByPk(pk, sortKeys.task.prefix), queryByPk(pk, sortKeys.project.prefix), queryByPk(pk, sortKeys.projectMembership.prefix)]);
  if ([...tasks, ...projects, ...memberships].some(inArea)) throw conflict("That Area has things filed under it now; delete it from the sidebar instead");
  await deleteItem(pk, sortKeys.area.for(areaId));
  await deleteSpaceContent(spaceFrom({ kind: "area", id: areaId, ownerId: userId }));
}

/** A Workspace Home's manager made goes again, by its owner, while it has no Projects. */
export async function undoWorkspace(userId: string, workspaceId: string): Promise<void> {
  await spaceAccess(userId, "workspace", workspaceId, "settings:edit");
  await deleteWorkspace(workspaceId);
}

/** A personal project Home's manager made goes again, but only while it has no tasks. */
export async function undoPersonalProject(userId: string, projectId: string): Promise<void> {
  const tasks = await queryByPk(userPk(userId), sortKeys.task.prefix);
  if (tasks.some((task) => task.projectId === projectId)) throw conflict("That project has tasks now; delete it from its settings instead");
  await deletePersonalProject(userId, projectId);
}

/** What Home's manager knows up front: every space the person has, with ids, and Home's own documents and tasks. */
export async function homeContext(space: Space, base: Omit<SpaceContext, "text">, baseSections: string[]): Promise<SpaceContext> {
  const userId = space.ownerId as string;
  const pk = userPk(userId);
  const [areas, personal, shared, workspaces, levels] = await Promise.all([
    activeAreas(userId),
    queryByPk(pk, sortKeys.project.prefix),
    listSharedProjects(userId),
    listWorkspaces(userId),
    queryByPk(pk, sortKeys.priorityLevel.prefix),
  ]);
  const areaName = new Map(areas.map((area) => [sortKeys.area.idOf(area), area.name as string]));
  const filedUnder = (ids: string[] | undefined) => (ids?.length ? ` (in ${ids.map((id) => areaName.get(id) ?? "?").join(", ")})` : "");
  const sections = [
    ...baseSections,
    "## Life Areas",
    ...(areas.length ? areas.map((area) => `- ${area.name} [${area.kind ?? "life"}]: area:${sortKeys.area.idOf(area)}`) : ["None."]),
    "## Personal projects",
    ...(personal.length ? personal.map((project) => `- ${project.name}${filedUnder(project.areaIds as string[])}: project:${sortKeys.project.idOf(project)}`) : ["None."]),
    "## Workspaces and their Projects",
  ];
  for (const workspace of workspaces) {
    sections.push(`- ${workspace.name} (${workspace.role}): workspace:${workspace.id}`);
    for (const project of shared.filter((candidate) => candidate.workspaceId === workspace.id)) sections.push(`  - ${project.name}: project:${project.id}`);
  }
  if (!workspaces.length) sections.push("None.");
  const loose = shared.filter((project) => !project.workspaceId);
  if (loose.length) sections.push("## Shared projects in no Workspace", ...loose.map((project) => `- ${project.name} (${project.role}): project:${project.id}`));
  const byOrder = [...levels].sort((a, b) => (a.order as number) - (b.order as number));
  sections.push("## Priority levels (most urgent first)", ...byOrder.map((level) => `- ${level.name}: ${sortKeys.priorityLevel.idOf(level)}`));
  return { ...base, text: sections.join("\n") };
}

/* Asking first (HOME.md, Asking first). */

/** Home's tools that make a new space: they always wait for the person's OK. */
export const CREATING_TOOLS = new Set(["add_area", "add_personal_project", "add_workspace", "add_project"]);

const KIND_OF: Record<string, StoredAction["kind"]> = {
  add_area: "area",
  add_personal_project: "project",
  add_workspace: "workspace",
  add_project: "project",
  add_task: "task",
  add_note: "note",
  add_folder: "folder",
  move_document: "move",
  unzip_file: "unzip",
  add_tracker_rows: "tracker_row",
  update_tracker_rows: "tracker_row",
  import_tracker: "tracker_import",
};

/** The Areas whose changes the person allowed without being asked. */
export async function allowedAreaIds(userId: string): Promise<string[]> {
  return ((await getItem(userPk(userId), SETTINGS_SK))?.homeAllowedAreaIds as string[] | undefined) ?? [];
}

export async function setAllowedAreaIds(userId: string, areaIds: string[]): Promise<void> {
  await updateItem(userPk(userId), SETTINGS_SK, { homeAllowedAreaIds: [...new Set(areaIds)] });
}

/**
 * Whether a change in this space waits for the person's OK, and the Area
 * they could allow from then on. The manager's own space never waits. For
 * Home, an Area or a personal project filed under one waits until they
 * allow that Area; for an Area, its own projects don't wait. Workspaces
 * and shared Projects always wait.
 */
export async function askFirst(home: Space, space: Space): Promise<{ ask: boolean; area?: { id: string; name: string } }> {
  if (space === home) return { ask: false };
  if (!space.ownerId) return { ask: true };
  // An Area's manager works in the person's own projects filed under it without asking.
  if (home.kind === "area") return { ask: false };
  const userId = home.ownerId as string;
  const areaIds =
    space.kind === "area" ? [space.id] : (((await getItem(userPk(userId), sortKeys.project.for(space.id)))?.areaIds as string[] | undefined) ?? []);
  const allowed = await allowedAreaIds(userId);
  if (areaIds.some((id) => allowed.includes(id))) return { ask: false };
  const area = areaIds[0] ? await getItem(userPk(userId), sortKeys.area.for(areaIds[0])) : undefined;
  return { ask: true, area: area ? { id: areaIds[0], name: area.name as string } : undefined };
}

/** A space this reply proposed making, named by a later tool call: changes in it wait too. */
export function plannedSpace(actions: ActionContext, input: Record<string, unknown>): { where: string; whereName?: string } | undefined {
  const named = typeof input.space === "string" ? input.space : typeof input.workspace_id === "string" ? `workspace:${input.workspace_id}` : "";
  const match = /^(area|project|workspace):(.+)$/.exec(named);
  const planned = match && actions.actions.find((action) => action.status === "proposed" && action.plannedId === match[2] && action.kind === match[1]);
  return planned ? { where: named, whereName: planned.fields.name as string | undefined } : undefined;
}

/** Records a change for the person to approve, and tells the model so. */
export function propose(
  actions: ActionContext,
  name: string,
  input: Record<string, unknown>,
  { where, whereName, plannedId, area }: { where?: string; whereName?: string; plannedId?: string; area?: { id: string; name: string } },
): string {
  const rows = Array.isArray(input.rows) ? input.rows.length : 0;
  const fields: StoredAction["fields"] = {
    name: (input.name as string | undefined) ?? (rows ? `${rows} row${rows === 1 ? "" : "s"}` : (input.document_id as string | undefined)),
    deadline: input.deadline as string | undefined,
    estimatedCost: typeof input.estimated_cost === "number" ? input.estimated_cost : undefined,
    costUnknown: input.cost_unknown === true && typeof input.estimated_cost !== "number" ? 1 : undefined,
    personal: name === "add_personal_project" ? 1 : undefined,
    change: name === "add_tracker_rows" ? "added" : name === "update_tracker_rows" ? "updated" : undefined,
  };
  const kind = KIND_OF[name] ?? "task";
  actions.actions.push({ kind, fields, where, whereName, status: "proposed", tool: { name, input }, plannedId, alwaysAllowArea: area });
  if (plannedId) return `Waiting for the person's OK. Once they give it, it will be ${kind}:${plannedId}: you can file things into it now, and they'll wait for the OK too.`;
  return "Waiting for the person's OK: it isn't done yet.";
}

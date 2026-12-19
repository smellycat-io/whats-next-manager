import { TableItem, getItem, projectPk, queryByPk, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { driveItems, toDriveItem } from "../lib/drive";
import { listMembers, listProjectPeople } from "../lib/members";
import { workspaceScope } from "../lib/scopes";
import type { Space } from "../lib/spaces";
import { workspaceProjectIds } from "../lib/workspace-projects";
import { areaReach, reachSection } from "./area";
import { homeContext } from "./home";

/** Enough to keep the context small however big a space gets; the manager reads documents on demand. */
const MAX_OUTLINE_ITEMS = 300;
const MAX_TASKS = 200;

export interface Person {
  userId: string;
  email: string | null;
}

/** What the manager knows about its space before it opens any document. */
export interface SpaceContext {
  name: string;
  /** The space's people, for a shared space; empty for a personal one. */
  people: Person[];
  /** A Workspace's Projects, which its tasks go into; empty otherwise. */
  projects: { id: string; name: string }[];
  /** The Markdown block given to the model. */
  text: string;
}

export async function nameOf(space: Space): Promise<string> {
  if (space.kind === "home") return "Home";
  if (space.ownerId) {
    const sortKey = space.kind === "area" ? sortKeys.area : sortKeys.project;
    return ((await getItem(userPk(space.ownerId), sortKey.for(space.id)))?.name as string | undefined) ?? "(deleted)";
  }
  return ((await getItem(space.pk, METADATA_SK))?.name as string | undefined) ?? "(deleted)";
}

/** The space's open tasks, with the project each is in for a Workspace. */
async function tasksOf(space: Space, projects: { id: string; name: string }[]): Promise<{ task: TableItem; project?: string }[]> {
  if (space.kind === "workspace") {
    const perProject = await Promise.all(projects.map(async (project) => (await queryByPk(projectPk(project.id), sortKeys.task.prefix)).map((task) => ({ task, project: project.name }))));
    return perProject.flat();
  }
  const tasks = await queryByPk(space.pk, sortKeys.task.prefix);
  // Home sees all the person's own tasks; shared ones are in their spaces.
  if (!space.ownerId || space.kind === "home") return tasks.map((task) => ({ task }));
  if (space.kind === "project") return tasks.filter((task) => task.projectId === space.id).map((task) => ({ task }));
  // An Area's tasks: those tagged with it, or untagged in a project tagged with it.
  const projectAreas = new Map((await queryByPk(space.pk, sortKeys.project.prefix)).map((project) => [sortKeys.project.idOf(project), (project.areaIds as string[] | undefined) ?? []]));
  return tasks
    .filter((task) => {
      const own = (task.areaIds as string[] | undefined) ?? [];
      const effective = own.length > 0 ? own : (projectAreas.get(task.projectId as string) ?? []);
      return effective.includes(space.id);
    })
    .map((task) => ({ task }));
}

function taskLine({ task, project }: { task: TableItem; project?: string }, people: Person[]): string {
  const details = [
    task.status as string,
    task.deadline && `due ${task.deadline}`,
    task.importance && `priority ${task.importance} of 10`,
    task.assignedToUserId && `assigned to ${people.find((person) => person.userId === task.assignedToUserId)?.email ?? "someone"}`,
    project && `in ${project}`,
    `id ${sortKeys.task.idOf(task)}`,
  ].filter(Boolean);
  return `- ${task.name} (${details.join(", ")})`;
}

function sizeLabel(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The Drive as an indented outline, folders first, each with the id read_document takes. */
async function outlineOf(space: Space): Promise<string[]> {
  const items = (await driveItems(space.drive)).map((item) => toDriveItem(space.drive, item)).filter((item) => item.uploadState !== "uploading");
  const lines: string[] = [];
  const walk = (parentId: string | null, depth: number) => {
    const children = items
      .filter((item) => item.parentId === parentId)
      .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || a.name.localeCompare(b.name));
    for (const item of children) {
      if (lines.length >= MAX_OUTLINE_ITEMS) return;
      const about = item.kind === "folder" ? "folder" : item.kind === "note" ? `note, edited ${item.updatedAt.slice(0, 10)}` : `${item.mimeType}, ${sizeLabel(item.size ?? 0)}, added ${item.createdAt.slice(0, 10)}`;
      lines.push(`${"  ".repeat(depth)}- ${item.name} [${about}] id: ${item.id}`);
      if (item.kind === "folder") walk(item.id, depth + 1);
    }
  };
  walk(null, 0);
  if (items.length > lines.length) lines.push(`(${items.length - lines.length} more not listed; search_documents finds them)`);
  return lines;
}

export async function spaceContext(space: Space, today: string): Promise<SpaceContext> {
  const name = await nameOf(space);
  const people: Person[] =
    space.ownerId === null
      ? (space.kind === "project" ? await listProjectPeople(space.id) : await listMembers(workspaceScope(space.id))).map(({ userId, email }) => ({ userId, email: email as string | null }))
      : [];
  const projects =
    space.kind === "workspace"
      ? await Promise.all(
          (await workspaceProjectIds(space.id)).map(async (id) => ({ id, name: ((await getItem(workspacePk(space.id), sortKeys.project.for(id)))?.name as string) ?? id })),
        )
      : [];

  const tasks = (await tasksOf(space, projects)).filter(({ task }) => !task.completed);
  const kindLabel = { area: "life Area", project: space.ownerId ? "personal project" : "shared Project", workspace: "Workspace", home: "person's own" }[space.kind];
  const sections = [
    `Today is ${today}. This is the ${kindLabel} "${name}".`,
    "## Documents",
    ...((await outlineOf(space)).join("\n") || "None yet.").split("\n"),
    `## Open tasks (${tasks.length})`,
    ...(tasks.length ? tasks.slice(0, MAX_TASKS).map((entry) => taskLine(entry, people)) : ["None."]),
  ];
  if (people.length) sections.push("## People", ...people.map((person) => `- ${person.email ?? person.userId}`));
  if (projects.length) sections.push("## Projects (a new task goes into one of these)", ...projects.map((project) => `- ${project.name} id: ${project.id}`));
  if (space.kind === "home") return homeContext(space, { name, people, projects }, sections);
  if (space.kind === "area") sections.push(...reachSection(await areaReach(space.ownerId as string, space.id)));
  return { name, people, projects, text: sections.join("\n") };
}

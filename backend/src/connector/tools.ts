import type Anthropic from "@anthropic-ai/sdk";
import type { Express } from "express";
import { ToolInputError } from "../manager/actions";
import { spaceContext } from "../manager/context";
import { MANAGER_TOOLS, runConfirmed } from "../manager/tools";
import type { ProjectRole } from "../lib/project-roles";
import { spaceAccess } from "../lib/space-access";
import type { SpaceKind } from "../lib/spaces";
import { callAs } from "./self-call";

/**
 * The tools a person's own Claude gets through the connector (AGENT.md,
 * Claude connector). The space tools are the AI manager's own, run in the
 * space Claude names; the rest go through the app's routes. Everything
 * runs as the person who connected, with their roles.
 */

export interface McpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Anthropic.Tool.InputSchema;
  annotations: { readOnlyHint: boolean; destructiveHint: false };
}

export type McpContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

/** Who's calling and the app to call into. */
export interface Caller {
  app: Express;
  userId: string;
}

const SPACE = {
  type: "string",
  description: 'Which space: "area:<id>", "project:<id>" or "workspace:<id>", as list_spaces gives them.',
} as const;

const READ_ONLY = new Set(["list_spaces", "open_space", "my_tasks", "read_document", "search_documents", "read_tracker"]);

const TITLES: Record<string, string> = {
  read_document: "Read a document",
  search_documents: "Search documents",
  add_task: "Add a task",
  add_project: "Add a Workspace Project",
  add_note: "Save a note",
  add_folder: "Make a folder",
  move_document: "Move a document",
  read_tracker: "Read a project tracker",
  add_tracker_rows: "Add tracker rows",
  update_tracker_rows: "Update tracker rows",
  import_tracker: "Import a tracker spreadsheet",
};

function tool(name: string, title: string, description: string, properties: Record<string, unknown>, required: string[]): McpTool {
  return { name, title, description, inputSchema: { type: "object", properties, required }, annotations: { readOnlyHint: READ_ONLY.has(name), destructiveHint: false } };
}

/** The manager's tools, each taking the space it works in. Its update_task isn't one: the connector's own changes a task from My tasks, in any space. */
const SPACE_TOOLS: McpTool[] = MANAGER_TOOLS.filter((candidate) => candidate.name !== "update_task").map(({ name, description, input_schema }) =>
  tool(name, TITLES[name] ?? name, description ?? "", { space: SPACE, ...(input_schema.properties as Record<string, unknown>) }, ["space", ...((input_schema.required as string[] | undefined) ?? [])]),
);

export const CONNECTOR_TOOLS: McpTool[] = [
  tool("list_spaces", "List spaces", "Lists the person's life Areas, Workspaces (with their Projects) and projects, with the space id each other tool takes. Start here.", {}, []),
  tool(
    "open_space",
    "Open a space",
    "What a space holds: its documents (with ids), open tasks (with ids), people and, for a Workspace, its Projects. Open a space before working in it.",
    { space: SPACE },
    ["space"],
  ),
  tool("my_tasks", "My tasks", "The person's open tasks: their own, and the shared tasks that reach them, soonest first, with ids for update_task.", {}, []),
  tool(
    "update_task",
    "Update a task",
    "Changes a task: its status (Done completes it), name, description, deadline, priority or, in a shared Project, its Lead (who sees it through).",
    {
      task_id: { type: "string" },
      project_id: { type: "string", description: "Required for a task in a shared or Workspace Project: the Project it's in." },
      status: { type: "string", enum: ["Backlog", "To Do", "In Progress", "Done"] },
      name: { type: "string" },
      description: { type: "string" },
      deadline: { type: "string", description: "YYYY-MM-DD, or empty to clear it." },
      importance: { type: "integer", minimum: 1, maximum: 10, description: "Priority within its project, 1 highest." },
      assignee_email: { type: "string", description: "Shared Projects only: someone on the Project, or empty to unassign." },
    },
    ["task_id"],
  ),
  tool(
    "log_time",
    "Log time",
    "Logs hours worked on a project, for billing.",
    {
      project_id: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD" },
      hours: { type: "number", minimum: 0 },
      task_id: { type: "string" },
      notes: { type: "string" },
      billable: { type: "boolean", description: "Defaults to true." },
    },
    ["project_id", "date", "hours"],
  ),
  ...SPACE_TOOLS,
];

function stringArg(input: Record<string, unknown>, name: string): string | undefined {
  const value = input[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ToolInputError(`${name} must be text`);
  return value;
}

/** The app's refusal (no such space, not allowed) as something Claude can read. */
function inputError(error: Error): never {
  throw new ToolInputError(error.message);
}

function spaceArg(input: Record<string, unknown>): { kind: SpaceKind; id: string } {
  const match = /^(area|project|workspace):(.+)$/.exec(stringArg(input, "space") ?? "");
  if (!match) throw new ToolInputError('space must be "area:<id>", "project:<id>" or "workspace:<id>"; list_spaces gives them');
  return { kind: match[1] as SpaceKind, id: match[2] };
}

interface Named {
  id: string;
  name: string;
}
interface ProjectRow extends Named {
  shared?: boolean;
  workspaceId?: string | null;
  role?: ProjectRole;
}
interface TaskRow extends Named {
  status: string;
  deadline: string | null;
  importance: number | null;
  projectId: string | null;
  completed: boolean;
}

async function listSpaces({ app, userId }: Caller): Promise<string> {
  const [areas, workspaces, projects] = await Promise.all([
    callAs<Named[]>(app, userId, "GET", "/areas"),
    callAs<(Named & { role: ProjectRole })[]>(app, userId, "GET", "/workspaces"),
    callAs<ProjectRow[]>(app, userId, "GET", "/projects"),
  ]);
  const lines = ["## Life Areas", ...(areas.length ? areas.map((area) => `- ${area.name}: area:${area.id}`) : ["None."]), "## Workspaces"];
  for (const workspace of workspaces) {
    lines.push(`- ${workspace.name} (${workspace.role}): workspace:${workspace.id}`);
    for (const project of projects.filter((candidate) => candidate.workspaceId === workspace.id)) lines.push(`  - Project ${project.name}: project:${project.id}`);
  }
  if (!workspaces.length) lines.push("None.");
  const others = projects.filter((project) => !project.workspaceId);
  lines.push("## Projects", ...(others.length ? others.map((project) => `- ${project.name}${project.shared ? ` (shared, ${project.role})` : ""}: project:${project.id}`) : ["None."]));
  return lines.join("\n");
}

async function myTasks({ app, userId }: Caller): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const [own, shared] = await Promise.all([callAs<TaskRow[]>(app, userId, "GET", "/tasks"), callAs<TaskRow[]>(app, userId, "GET", `/tasks/mine?today=${today}`)]);
  const open = [...own.map((task) => ({ task, shared: false })), ...shared.map((task) => ({ task, shared: true }))]
    .filter(({ task }) => !task.completed)
    .sort((a, b) => (a.task.deadline ?? "9999").localeCompare(b.task.deadline ?? "9999"));
  if (!open.length) return "No open tasks.";
  return open
    .map(({ task, shared: isShared }) => {
      const details = [task.status, task.deadline && `due ${task.deadline}`, task.importance && `priority ${task.importance}`, `task_id ${task.id}`, isShared && `project_id ${task.projectId}`];
      return `- ${task.name} (${details.filter(Boolean).join(", ")})`;
    })
    .join("\n");
}

async function updateTask({ app, userId }: Caller, input: Record<string, unknown>): Promise<string> {
  const taskId = stringArg(input, "task_id");
  if (!taskId) throw new ToolInputError("task_id is required");
  const projectId = stringArg(input, "project_id");
  const change: Record<string, unknown> = {};
  for (const [field, key] of [
    ["name", "name"],
    ["description", "description"],
  ] as const) {
    const value = stringArg(input, field);
    if (value !== undefined) change[key] = value;
  }
  const deadline = stringArg(input, "deadline");
  if (deadline !== undefined) change.deadline = deadline || null;
  if (input.importance !== undefined) change.importance = input.importance;
  const status = stringArg(input, "status");
  if (status !== undefined) Object.assign(change, { status, completed: status === "Done" });
  const email = stringArg(input, "assignee_email");
  if (email !== undefined) {
    if (!projectId) throw new ToolInputError("assignee_email needs the task's project_id");
    if (!email) change.assignedToUserId = null;
    else {
      const people = await callAs<{ userId: string; email: string | null }[]>(app, userId, "GET", `/projects/${encodeURIComponent(projectId)}/members`);
      const person = people.find((candidate) => candidate.email?.toLowerCase() === email.trim().toLowerCase());
      if (!person) throw new ToolInputError(`${email} isn't on that Project`);
      change.assignedToUserId = person.userId;
    }
  }
  if (!Object.keys(change).length) throw new ToolInputError("Say what to change");
  // A shared Project's tasks live with it; a personal project's are the person's own, at /tasks.
  const shared = projectId !== undefined && (await spaceAccess(userId, "project", projectId, "tasks:edit").catch(inputError)).space.ownerId === null;
  const path = shared ? `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}` : `/tasks/${encodeURIComponent(taskId)}`;
  const updated = await callAs<TaskRow>(app, userId, "PUT", path, change);
  return `Updated "${updated.name}" (${updated.status}${updated.deadline ? `, due ${updated.deadline}` : ""}).`;
}

async function logTime({ app, userId }: Caller, input: Record<string, unknown>): Promise<string> {
  const entry = await callAs<{ hours: number; date: string }>(app, userId, "POST", "/time-entries", {
    projectId: stringArg(input, "project_id"),
    date: stringArg(input, "date"),
    hours: input.hours,
    taskId: stringArg(input, "task_id"),
    notes: stringArg(input, "notes"),
    billable: input.billable,
  });
  return `Logged ${entry.hours} hours on ${entry.date}.`;
}

/** Runs one of the manager's tools in the space Claude named, with the role it needs there. */
async function runInSpace({ userId }: Caller, name: string, input: Record<string, unknown>): Promise<string | McpContent[]> {
  const { kind, id } = spaceArg(input);
  // Each tool checks the section it changes against the person's role there (PERMISSIONS.md).
  const { space, role } = await spaceAccess(userId, kind, id, "settings:view").catch(inputError);
  const context = await spaceContext(space, new Date().toISOString().slice(0, 10), [userId]);
  if (name === "open_space") return context.text;
  const { space: _space, ...rest } = input;
  // The person's own Claude asks them before each tool call, so its changes are already confirmed (AI-MANAGER.md, Confirming changes).
  return asMcpContent(await runConfirmed({ space, context, askedBy: userId, role, actions: [], readsPdfs: false }, name, rest));
}

/** The manager's tool output as MCP content: text and images. */
function asMcpContent(content: Anthropic.ToolResultBlockParam["content"]): string | McpContent[] {
  if (typeof content === "string" || content === undefined) return content ?? "";
  return content.flatMap((block): McpContent[] => {
    if (block.type === "text") return [{ type: "text", text: block.text }];
    if (block.type === "image" && block.source.type === "base64") return [{ type: "image", data: block.source.data, mimeType: block.source.media_type }];
    return [];
  });
}

/** Runs a connector tool; a bad input or a refusal comes back as an error result Claude can act on. */
export async function callTool(caller: Caller, name: string, input: Record<string, unknown>): Promise<{ content: McpContent[]; isError: boolean }> {
  const asContent = (result: string | McpContent[]): McpContent[] => (typeof result === "string" ? [{ type: "text", text: result }] : result);
  try {
    const result =
      name === "list_spaces"
        ? await listSpaces(caller)
        : name === "my_tasks"
          ? await myTasks(caller)
          : name === "update_task"
            ? await updateTask(caller, input)
            : name === "log_time"
              ? await logTime(caller, input)
              : name === "open_space" || SPACE_TOOLS.some((candidate) => candidate.name === name)
                ? await runInSpace(caller, name, input)
                : `There's no tool called ${name}.`;
    return { content: asContent(result), isError: false };
  } catch (error) {
    if (!(error instanceof ToolInputError)) throw error;
    return { content: [{ type: "text", text: error.message }], isError: true };
  }
}

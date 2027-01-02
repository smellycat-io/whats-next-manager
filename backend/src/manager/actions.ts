import { CHAT_MANAGER_ID, TRACKER_TABS, TRACKER_TEMPLATE, type TaskStatus, type TrackerRowInput, type TrackerTab } from "life-dashboard-shared-types";
import { columnsOf, invitedLabel, readXlsxSheets, trackerRowsFromSheets, zipEntries, ZipError, WORDS, capitalized } from "life-dashboard-task-rules";
import { type TableItem, getItem, projectPk, queryByPk, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { HttpError, badRequest, conflict, forbidden, notFound } from "../http/errors";
import type { StoredAction } from "../lib/chats";
import { addStoredFile, createDriveItem, deleteDriveItem, driveItem, driveItems, FILE_MAX_BYTES, updateDriveItem } from "../lib/drive";
import { XLSX_TYPE, ZIP_TYPES, inflateRaw, mimeTypeOf } from "../lib/file-types";
import { listMembers, listProjectPeople } from "../lib/members";
import { invitedProjectPeople } from "../lib/task-people";
import { withPlaces } from "../lib/task-places";
import { type Need, type ProjectRole, assertMeets, can, meets, roleIn } from "../lib/project-roles";
import { projectScope, workspaceScope } from "../lib/scopes";
import { createSharedProject, deleteSharedProject } from "../lib/shared-projects";
import { roleInSpace, spaceAccess } from "../lib/space-access";
import { type Space, type SpaceKind, spaceFrom } from "../lib/spaces";
import { spaceTasks, workspaceProjects } from "../lib/space-tasks";
import { getEpic, workspaceOfProject } from "../lib/epics";
import { TaskTarget, createTask } from "../lib/task-create";
import { type TaskFields, deleteTask, taskUpdatesPrefix } from "../lib/tasks";
import { updateTask } from "../lib/task-update";
import { addTrackerRow, deleteTrackerRow, replaceTracker, trackerRows, updateTrackerRow, visibleTrackerRows } from "../lib/tracker";
import { fileKey, readFile } from "../storage/files";
import { type SpaceContext, taskPeopleWords } from "./context";
import { undoArea, undoPersonalProject, undoWorkspace } from "./home";
import { undoReportAttach } from "./desk";
import { queryTasks } from "../lib/task-items";

/**
 * The changes the manager makes (AI-MANAGER.md, What the manager
 * changes): tasks, notes, Workspace Projects and tracker rows, once the
 * person who asked confirms each. Each is made as that person, through the
 * same functions as the app, so their role on the space (and on a
 * Workspace's Project) decides what it may do. Each is recorded on the
 * reply so it can be undone.
 */


/** Who the manager is working for, where, and what it has done so far in this reply. */
export interface ActionContext {
  space: Space;
  context: SpaceContext;
  /** The person whose question this reply answers. */
  askedBy: string;
  /** Their role in `space`: each change checks it gives that section's edit (PERMISSIONS.md). */
  role: ProjectRole;
  actions: StoredAction[];
  /** The AI jobs the reply used, once it's done: a desk's report records them (DESKS.md). */
  jobsUsed?: number | null;
}

/** A request the model can fix: its message goes back to it as a tool error. */
export class ToolInputError extends Error {}

/** A text field of a tool's input, trimmed; blank counts as absent. */
export function stringField(input: Record<string, unknown>, name: string, required = false): string | undefined {
  const value = input[name];
  if (value === undefined || value === null || value === "") {
    if (required) throw new ToolInputError(`${name} is required`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`${name} must be text`);
  return value.trim();
}

/** A document the chat's readers may see; one in a desk's folder some of them aren't on reads as missing. */
async function seenDocument(actions: ActionContext, documentId: string): Promise<TableItem> {
  if (actions.context.hiddenDocuments?.has(documentId)) throw new ToolInputError(`No document has the id ${documentId}`);
  return asToolInput(() => driveItem(actions.space.drive, documentId));
}

/** Turns the app's own 4xx refusals (a bad cell, a missing row) into errors the model can fix. */
export async function asToolInput<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError && error.statusCode < 500) throw new ToolInputError(error.message);
    throw error;
  }
}

export function record(actions: ActionContext, action: Omit<StoredAction, "status" | "confirmedBy">): void {
  actions.actions.push({ ...action, status: "done", confirmedBy: actions.askedBy });
}

/** Refuses a change the asker's role doesn't allow, in words the model can pass on. */
export function assertAskerCan(role: ProjectRole | undefined, need: Need): void {
  if (!meets(role, need)) throw new ToolInputError(`The person asking can't ${need.endsWith(":edit") ? "change" : "see"} ${need.split(":")[0]} there`);
}

/** A Workspace Project's space and the asker's role on it; or the space itself. */
async function targetSpace(actions: ActionContext, projectId: string | undefined): Promise<{ space: Space; role: ProjectRole }> {
  const { space, context } = actions;
  if (!projectId) return { space, role: actions.role };
  if (space.kind !== "workspace") throw new ToolInputError("project_id is only for a Workspace's Projects");
  if (!context.projects.some((project) => project.id === projectId)) throw new ToolInputError("project_id must be one of the Workspace's Projects");
  const role = await roleIn(projectScope(projectId), actions.askedBy);
  if (!role) throw new ToolInputError("The person asking isn't on that Project");
  return { space: spaceFrom({ kind: "project", id: projectId, ownerId: null }), role };
}

/** The tracker a tool reads or changes: a Workspace's, a shared Project's, or one of a Workspace's Projects'. */
async function trackerSpace(actions: ActionContext, projectId: string | undefined): Promise<{ space: Space; role: ProjectRole }> {
  const target = await targetSpace(actions, projectId);
  if (target.space.ownerId) throw new ToolInputError("Only Workspaces and shared Projects have trackers");
  return target;
}

// ---- Tasks, notes and Projects ----

/**
 * Someone on a shared Project, by email (any case), or invited to it and
 * not joined yet (COLLABORATION.md, Task people): their id, the name the
 * manager's lines show, and their role there.
 */
async function projectPerson(projectId: string, email: string): Promise<{ userId: string; name: string; role?: string } | undefined> {
  const lower = email.toLowerCase();
  const person = (await listProjectPeople(projectId)).find((each) => (each.email as string | null)?.toLowerCase() === lower);
  if (person) return { userId: person.userId as string, name: (person.displayName as string | null | undefined) || (person.email as string), role: person.role as string };
  const invited = (await invitedProjectPeople(projectId)).find((each) => each.email === lower);
  return invited && { userId: invited.userId, name: invitedLabel(lower), role: invited.role };
}

/**
 * Who a task the manager adds is for, as its line in the reply says
 * (AI-MANAGER.md, Confirming changes): the assignee by name, or that a
 * shared task is unassigned. Checked when it's proposed, so a wrong email
 * goes back to the model at once. A Project proposed in the same reply has
 * no people to check yet, so its assignee shows by email.
 */
export async function proposedTaskAssignee(
  space: Space,
  askedBy: string,
  input: { projectId?: string; assigneeEmail?: string },
  plannedIds: string[],
): Promise<StoredAction["fields"]> {
  if (space.ownerId) {
    if (input.assigneeEmail) throw new ToolInputError("Tasks in a personal space have no assignee");
    return {};
  }
  if (space.kind === "workspace" && !input.projectId) throw new ToolInputError("On a Workspace, project_id says which Project the task goes into");
  if (!input.assigneeEmail) return { unassigned: 1 };
  const projectId = space.kind === "workspace" ? input.projectId! : space.id;
  if (plannedIds.includes(projectId)) return { assigneeEmail: input.assigneeEmail };
  if (!(await roleIn(projectScope(projectId), askedBy))) throw new ToolInputError("The person asking isn't on that Project");
  const person = await projectPerson(projectId, input.assigneeEmail);
  if (!person) throw new ToolInputError(`${input.assigneeEmail} isn't on that Project`);
  return { assigneeName: person.name };
}

export interface TaskInput {
  name: string;
  description?: string;
  deadline?: string;
  importance?: number;
  assigneeEmail?: string;
  /** Costs are the budget section's: the asker needs budget:edit to set them. */
  estimatedCost?: number;
  costUnknown?: boolean;
  projectId?: string;
  trackerRowId?: string;
}

export async function addTask(actions: ActionContext, input: TaskInput): Promise<string> {
  const { space } = actions;
  assertAskerCan(actions.role, "tasks:edit");
  const costs = { estimatedCost: input.estimatedCost, costUnknown: input.costUnknown };
  const hasCost = costs.estimatedCost !== undefined || costs.costUnknown !== undefined;
  const task = { name: input.name, description: input.description, deadline: input.deadline, importance: input.importance, ...costs };
  // What the reply shows: the amount, or 1 for an unknown cost.
  const costFields = { estimatedCost: costs.estimatedCost, costUnknown: costs.costUnknown ? 1 : undefined };
  if (space.ownerId) {
    if (input.assigneeEmail) throw new ToolInputError("Tasks in a personal space have no assignee");
    if (input.trackerRowId) throw new ToolInputError("A personal space has no tracker");
    const target: TaskTarget = { pk: userPk(space.ownerId), userId: space.ownerId, actorUserId: actions.askedBy };
    const placed = space.kind === "area" ? { areaIds: [space.id] } : { projectId: space.id };
    const taskId = sortKeys.task.idOf(await asToolInput(() => createTask(target, { ...task, ...placed })));
    record(actions, { kind: "task", fields: { name: input.name, deadline: input.deadline, ...costFields }, resultId: taskId });
    return taskId;
  }
  if (space.kind === "workspace" && !input.projectId) throw new ToolInputError("On a Workspace, project_id says which Project the task goes into");
  const { space: project, role } = await targetSpace(actions, input.projectId);
  assertAskerCan(role, "tasks:edit");
  if (hasCost) assertAskerCan(role, "budget:edit");
  const assignee = input.assigneeEmail ? await projectPerson(project.id, input.assigneeEmail) : undefined;
  if (input.assigneeEmail && !assignee) throw new ToolInputError(`${input.assigneeEmail} isn't on that Project`);
  const target: TaskTarget = { pk: project.pk, sharedProjectId: project.id, userId: actions.askedBy, actorUserId: actions.askedBy };
  const taskId = sortKeys.task.idOf(await asToolInput(() => createTask(target, { ...task, assignedToUserId: assignee?.userId })));
  if (input.trackerRowId) await asToolInput(() => updateTrackerRow(project, actions.askedBy, input.trackerRowId!, { taskId }, role));
  const who = assignee ? { assigneeName: assignee.name } : { unassigned: 1 };
  record(actions, { kind: "task", fields: { name: input.name, deadline: input.deadline, ...who, projectId: input.projectId, ...costFields }, resultId: taskId });
  return taskId;
}

// ---- Changing tasks ----

/** What update_task may change: everything the task panel does, but never deleting (AI-MANAGER.md, Changing tasks). */
export interface TaskChanges {
  name?: string;
  description?: string | null;
  deadline?: string | null;
  importance?: number | null;
  status?: TaskStatus;
  /** The Lead, by email; shared spaces only; null leaves it with no Lead. */
  assigneeEmail?: string | null;
  /** Everyone else Involved, by email; replaces the list, [] clears it. */
  involvedEmails?: string[];
  estimatedCost?: number | null;
  actualCost?: number | null;
  costUnknown?: boolean;
  deskId?: string | null;
  programId?: string | null;
  /** What it waits on before it can start (the app's "Waits on"): task names or ids as given, task ids once resolved; [] clears it. */
  waitsOn?: string[];
}

const COST_CHANGES = ["estimatedCost", "actualCost", "costUnknown"] as const;

/** The changes in words, for the person to read on the proposal and after: "due 2027-01-05, priority 3". `blockers` names what it waits on. */
export function taskChangeSummary(changes: TaskChanges, blockers: string[] = changes.waitsOn ?? []): string {
  const set = (value: unknown) => value !== undefined;
  return [
    set(changes.name) && `renamed to "${changes.name}"`,
    set(changes.description) && (changes.description ? "new description" : "description cleared"),
    set(changes.deadline) && (changes.deadline ? `due ${changes.deadline}` : "no deadline"),
    set(changes.importance) && (changes.importance ? `priority ${changes.importance}` : "no priority"),
    set(changes.status) && (changes.status === "Done" ? "marked done" : `moved to ${changes.status}`),
    set(changes.assigneeEmail) && (changes.assigneeEmail ? `Lead ${changes.assigneeEmail}` : "no Lead"),
    set(changes.involvedEmails) && (changes.involvedEmails?.length ? `involved ${changes.involvedEmails.join(", ")}` : "no one involved"),
    set(changes.estimatedCost) && (changes.estimatedCost === null ? "no estimate" : `estimated $${changes.estimatedCost}`),
    changes.costUnknown === true && "cost unknown",
    set(changes.actualCost) && (changes.actualCost === null ? "no actual cost" : `cost $${changes.actualCost}`),
    set(changes.deskId) && (changes.deskId ? "onto a desk" : "off its desk"),
    set(changes.programId) && (changes.programId ? "into a program" : "out of its program"),
    set(changes.waitsOn) && (blockers.length ? `waits on ${blockers.map((name) => `"${name}"`).join(", ")}` : "waits on nothing"),
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * One of a space's tasks, by id, where it lives, and the asker's role over
 * it. A Workspace's are in its Projects: those the context lists (what
 * every reader reaches), or else those the asker reaches.
 */
async function taskOfSpace(
  space: Space,
  askedBy: string,
  spaceRole: ProjectRole,
  taskId: string,
  known?: { id: string; name: string }[],
): Promise<{ task: TableItem; target: TaskTarget; role: ProjectRole; projectId?: string }> {
  const projects = space.kind === "workspace" ? (known ?? (await workspaceProjects(space.id, [askedBy]))) : [];
  const found = (await spaceTasks(space, projects)).find(({ task }) => sortKeys.task.idOf(task) === taskId);
  if (!found) throw new ToolInputError(`No task here has the id ${taskId}`);
  if (space.ownerId) return { task: found.task, target: { pk: userPk(space.ownerId), userId: space.ownerId, actorUserId: askedBy }, role: spaceRole };
  const projectId = found.projectId ?? space.id;
  const role = found.projectId ? await roleIn(projectScope(projectId), askedBy) : spaceRole;
  if (!role) throw new ToolInputError("The person asking isn't on that task's Project");
  return { task: found.task, target: { pk: projectPk(projectId), sharedProjectId: projectId, userId: askedBy, actorUserId: askedBy }, role, projectId: found.projectId };
}

/**
 * The tasks a task is to wait on, from names or ids, among the other tasks
 * where it lives (blockers share a partition). An id matches exactly; a
 * name matches an open task's name in any case, or else part of one. A
 * name that matches no task, or several, goes back to the model, with the
 * candidates so it can ask the person which one they mean.
 */
async function resolveBlockers(pk: string, taskId: string, refs: string[]): Promise<{ id: string; name: string }[]> {
  const others = (await queryTasks(pk))
    .map((item) => ({ id: sortKeys.task.idOf(item), name: item.name as string, open: item.completed !== true }))
    .filter((task) => task.id !== taskId);
  return refs.map((ref) => {
    const byId = others.find((task) => task.id === ref);
    if (byId) return byId;
    const wanted = ref.trim().toLowerCase();
    const open = others.filter((task) => task.open);
    const exact = open.filter((task) => task.name.toLowerCase() === wanted);
    const matches = exact.length ? exact : open.filter((task) => task.name.toLowerCase().includes(wanted));
    if (matches.length === 1) return matches[0];
    if (matches.length === 0) throw new ToolInputError(`No open task here is called "${ref}"`);
    const listed = matches.map((task) => `"${task.name}" (task_id ${task.id})`).join(", ");
    throw new ToolInputError(`"${ref}" matches several tasks: ${listed}. Ask the person which one they mean, then give its task_id.`);
  });
}

/** A change with what it waits on found (ids, and their names for the summary), or as it was. */
async function withBlockers(target: TaskTarget, taskId: string, changes: TaskChanges): Promise<{ changes: TaskChanges; blockers?: string[] }> {
  if (changes.waitsOn === undefined) return { changes };
  const found = await resolveBlockers(target.pk, taskId, changes.waitsOn);
  return { changes: { ...changes, waitsOn: found.map((task) => task.id) }, blockers: found.map((task) => task.name) };
}

/**
 * What a proposed change shows: which task, by its name now, and the
 * changes in words; what it's to wait on is found by name here, and the
 * change comes back with their ids, so Do it changes exactly those.
 */
export async function proposedTaskChange(
  space: Space,
  askedBy: string,
  spaceRole: ProjectRole,
  taskId: string,
  changes: TaskChanges,
  known?: { id: string; name: string }[],
): Promise<{ name: string; summary: string; changes: TaskChanges }> {
  const { task, target } = await taskOfSpace(space, askedBy, spaceRole, taskId, known);
  const found = await withBlockers(target, taskId, changes);
  return { name: task.name as string, summary: taskChangeSummary(found.changes, found.blockers), changes: found.changes };
}

/** How many progress entries read_task shows, newest last. */
const READ_TASK_PROGRESS = 10;

/**
 * A task in full, for the manager (AI-MANAGER.md, Changing tasks): its
 * fields, description, every comment and its latest progress.
 */
export async function readTask(actions: ActionContext, taskId: string): Promise<string> {
  const { task, target } = await taskOfSpace(actions.space, actions.askedBy, actions.role, taskId, actions.context.projects);
  const people = actions.context.people;
  const emailOf = (userId: unknown) => people.find((person) => person.userId === userId)?.email ?? undefined;
  const nameOf = (userId: unknown) => (userId === CHAT_MANAGER_ID ? "Manager" : (emailOf(userId) ?? (actions.space.ownerId === userId ? "The owner" : "Someone")));
  const log = await queryByPk(target.pk, taskUpdatesPrefix(taskId));
  const line = (entry: TableItem) => `- [${String(entry.createdAt).slice(0, 16).replace("T", " ")}] ${entry.kind === "comment" ? nameOf(entry.actorUserId) : entry.kind}: ${entry.text}`;
  const comments = log.filter((entry) => entry.kind === "comment");
  const progress = log.filter((entry) => entry.kind !== "comment").slice(-READ_TASK_PROGRESS);
  const facts = [
    task.status as string,
    task.deadline && `due ${task.deadline}`,
    task.importance && `priority ${task.importance} of 10`,
    taskPeopleWords(task, emailOf),
    typeof task.estimatedCost === "number" && `estimated $${task.estimatedCost}`,
    task.costUnknown && "cost unknown",
  ].filter(Boolean);
  const epic = await epicOfTask(target, task);
  const blockerIds = (task.blockedByTaskIds as string[] | undefined) ?? [];
  const blockers = blockerIds.length ? (await queryTasks(target.pk)).filter((item) => blockerIds.includes(sortKeys.task.idOf(item))) : [];
  return [
    `Task "${task.name}" (id ${taskId}): ${facts.join(", ")}`,
    `Description: ${(task.description as string | undefined) || "none"}`,
    ...(epic ? [`${capitalized(WORDS.epic)}: "${epic}"`] : []),
    `Waits on: ${blockers.length ? blockers.map((item) => `"${item.name}" (task_id ${sortKeys.task.idOf(item)})`).join(", ") : "nothing"}`,
    `## Comments (${comments.length})`,
    ...(comments.length ? comments.map(line) : ["None."]),
    `## Progress (latest ${progress.length})`,
    ...(progress.length ? progress.map(line) : ["None."]),
  ].join("\n");
}

/** The name of the epic a Workspace Project's task is in (EPICS.md), if any. */
async function epicOfTask(target: TaskTarget, task: TableItem): Promise<string | null> {
  const workspaceId = task.epicId && target.sharedProjectId ? await workspaceOfProject(target.sharedProjectId) : null;
  return workspaceId ? (((await getEpic(workspaceId, task.epicId as string))?.name as string | undefined) ?? null) : null;
}

/** The task's fields as the update would send them: status carries completed, waiting is blockedByTaskIds, and the Lead and Involved are found by email. */
async function taskBodyOf(changes: TaskChanges, target: TaskTarget): Promise<Partial<TaskFields>> {
  const { assigneeEmail, involvedEmails, status, waitsOn, ...rest } = changes;
  const body: Partial<TaskFields> = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined));
  if (status) Object.assign(body, { status, completed: status === "Done" });
  if (waitsOn) body.blockedByTaskIds = waitsOn;
  if (assigneeEmail === undefined && involvedEmails === undefined) return body;
  const projectId = target.sharedProjectId;
  if (!projectId) throw new ToolInputError("Tasks in a personal space have no assignee");
  const personId = async (email: string) => {
    const person = await projectPerson(projectId, email);
    if (!person) throw new ToolInputError(`${email} isn't on that Project`);
    return person.userId;
  };
  if (assigneeEmail !== undefined) body.assignedToUserId = assigneeEmail ? await personId(assigneeEmail) : null;
  if (involvedEmails !== undefined) body.involvedUserIds = await Promise.all(involvedEmails.map(personId));
  return body;
}

/** A task field as it was, for Undo: nothing it waited on, or no one Involved, is an empty list (the API takes no null there), any other missing field null. */
function fieldBefore(item: TableItem, key: string): unknown {
  if (key === "completed") return item.completed === true;
  if (key === "blockedByTaskIds" || key === "involvedUserIds") return item[key] ?? [];
  return item[key] ?? null;
}

/**
 * Changes one of the space's tasks, once the asker confirms it, through
 * the app's own update. What it had before is kept, so Undo can put it
 * back. Costs take the budget's edit, the rest the tasks' (PERMISSIONS.md).
 */
export async function changeTask(actions: ActionContext, taskId: string, given: TaskChanges): Promise<string> {
  const { task, target, role, projectId } = await taskOfSpace(actions.space, actions.askedBy, actions.role, taskId, actions.context.projects);
  const { changes, blockers } = await withBlockers(target, taskId, given);
  const changed = Object.keys(changes).filter((key) => changes[key as keyof TaskChanges] !== undefined);
  if (changed.length === 0) throw new ToolInputError("Say at least one thing to change");
  const touchesCosts = COST_CHANGES.some((field) => changes[field] !== undefined);
  assertAskerCan(role, touchesCosts && changed.every((key) => (COST_CHANGES as readonly string[]).includes(key)) ? "budget:edit" : "tasks:edit");
  if (touchesCosts) assertAskerCan(role, "budget:edit");

  const body = await taskBodyOf(changes, target);
  // A field it hadn't is null (or an empty list), so Undo clears it; one never marked done is open.
  // A Workspace Project task's status can move it and give it a Lead (LIST.md), so Undo puts those back too.
  const keys = [...Object.keys(body), ...(target.sharedProjectId && body.status !== undefined ? PLACE_FIELDS : [])];
  const fieldsOf = async (item: TableItem) => {
    const shown = keys.includes("place") ? (await withPlaces([item]))[0] : item;
    return Object.fromEntries(keys.map((key) => [key, fieldBefore(shown, key)]));
  };
  const before = await fieldsOf(task);
  const updated = await asToolInput(() => updateTask(target, taskId, body));
  record(actions, {
    kind: "task_update",
    fields: { name: task.name as string, changes: taskChangeSummary(changes, blockers), projectId },
    resultId: taskId,
    previous: { before: JSON.stringify(before), after: JSON.stringify(await fieldsOf(updated)) },
  });
  return `Updated the task "${updated.name}".`;
}

const PLACE_FIELDS = ["place", "assignedToUserId"];

/** A task the manager changed gets its fields back, but only while nobody's changed them since. */
async function undoTaskUpdate(target: TaskTarget, action: StoredAction): Promise<void> {
  const taskId = action.resultId!;
  const stored = await getItem(target.pk, sortKeys.task.for(taskId));
  if (!stored) throw conflict("That task is gone");
  const after = JSON.parse(action.previous?.after ?? "{}") as Record<string, unknown>;
  const current = "place" in after ? (await withPlaces([stored]))[0] : stored;
  const since = Object.entries(after).some(([key, value]) => JSON.stringify(current[key] ?? null) !== JSON.stringify(value));
  if (since) throw conflict(`${action.fields.name} has changed since; change it by hand instead`);
  await updateTask(target, taskId, JSON.parse(action.previous?.before ?? "{}") as Partial<TaskFields>);
}

export async function addProject(actions: ActionContext, name: string, id?: string): Promise<string> {
  const { space, context } = actions;
  if (space.kind !== "workspace") throw new ToolInputError("Only a Workspace can have new Projects");
  assertAskerCan(actions.role, "projects:edit");
  if (context.projects.some((project) => project.name.toLowerCase() === name.toLowerCase())) throw new ToolInputError(`The Workspace already has a Project called ${name}`);
  const member = (await listMembers(workspaceScope(space.id))).find((person) => person.userId === actions.askedBy);
  if (!member) throw forbidden();
  const owner = { email: (member.email as string | null) ?? "", displayName: (member.displayName as string | null | undefined) ?? null };
  const project = await createSharedProject({ name, ownerId: actions.askedBy, owner, areaIds: [], workspaceId: space.id }, id);
  // Later tools in this reply can put tasks and rows into it.
  context.projects.push({ id: project.id, name });
  record(actions, { kind: "project", fields: { name }, resultId: project.id });
  return project.id;
}

export async function addNote(actions: ActionContext, input: { name: string; body: string; folderId?: string }, id?: string): Promise<string> {
  assertAskerCan(actions.role, "documents:edit");
  const { drive } = actions.space;
  const note = await asToolInput(() => createDriveItem(drive, actions.askedBy, { kind: "note", name: input.name, body: input.body, parentId: input.folderId ?? null }, id));
  const noteId = drive.items.idOf(note);
  record(actions, { kind: "note", fields: { name: input.name, folderId: input.folderId }, resultId: noteId });
  return noteId;
}

/** The month's "Chat notes" note, where team chat's context goes (CHAT.md): "Chat notes, December 2026". */
export function chatNotesName(today: Date): string {
  return `Chat notes, ${today.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`;
}

/**
 * Adds what #general decided to the month's Chat notes, making the note the
 * first time. The text it had before is kept, so Undo can put it back.
 */
export async function saveContext(actions: ActionContext, text: string, today = new Date()): Promise<string> {
  assertAskerCan(actions.role, "documents:edit");
  const { drive } = actions.space;
  const name = chatNotesName(today);
  const dated = `${today.toISOString().slice(0, 10)}: ${text.trim()}`;
  const existing = (await driveItems(drive)).find((item) => item.kind === "note" && !item.parentId && item.name === name);
  if (!existing) {
    await addNote(actions, { name, body: dated });
    return `Started ${name}.`;
  }
  const before = (existing.body as string | undefined) ?? "";
  const noteId = drive.items.idOf(existing);
  await updateDriveItem(drive, noteId, actions.askedBy, { body: before ? `${before}\n${dated}` : dated });
  record(actions, { kind: "note_append", fields: { name, added: dated }, resultId: noteId, previous: { body: before } });
  return `Added to ${name}.`;
}

/** Makes a folder in the space's Documents, inside another one when given. */
export async function addFolder(actions: ActionContext, input: { name: string; parentId?: string }, id?: string): Promise<string> {
  assertAskerCan(actions.role, "documents:edit");
  const { drive } = actions.space;
  const parentName = input.parentId ? ((await seenDocument(actions, input.parentId)).name as string) : undefined;
  const folder = await asToolInput(() => createDriveItem(drive, actions.askedBy, { kind: "folder", name: input.name, parentId: input.parentId ?? null }, id));
  const folderId = drive.items.idOf(folder);
  record(actions, { kind: "folder", fields: { name: input.name, parentName }, resultId: folderId });
  return folderId;
}

/** Moves a document or folder into a folder, or to the top of Documents when none is given. */
export async function moveDocument(actions: ActionContext, input: { id: string; folderId?: string }): Promise<string> {
  assertAskerCan(actions.role, "documents:edit");
  const { drive } = actions.space;
  const item = await seenDocument(actions, input.id);
  const folderName = input.folderId ? ((await seenDocument(actions, input.folderId)).name as string) : undefined;
  await asToolInput(() => updateDriveItem(drive, input.id, actions.askedBy, { parentId: input.folderId ?? null }));
  record(actions, { kind: "move", fields: { name: item.name as string, folderName }, resultId: input.id, previous: { parentId: (item.parentId as string | undefined) ?? "" } });
  return folderName ?? "the top of Documents";
}

/** The most an unzip makes, so a zip bomb can't fill a Drive (AI-MANAGER.md, Unzipping). */
export const UNZIP_MAX_FILES = 500;
export const UNZIP_MAX_BYTES = 200 * 1024 * 1024;

/** Files zips carry that nobody wants: Mac resource forks and folder settings, Windows thumbnails. */
const JUNK = /(^|\/)(__MACOSX\/|\._|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i;

/**
 * Unzips a .zip in Documents into a new folder named after it, beside the
 * zip or in `folderId`, keeping the zip's folders. Returns what it made.
 */
export async function unzipDocument(actions: ActionContext, input: { id: string; folderId?: string }): Promise<{ folderId: string; folderName: string; files: number }> {
  assertAskerCan(actions.role, "documents:edit");
  const { drive } = actions.space;
  const zip = await seenDocument(actions, input.id);
  if (input.folderId) await seenDocument(actions, input.folderId);
  if (zip.kind !== "file" || !ZIP_TYPES.includes(zip.mimeType as string)) throw new ToolInputError("id must be a .zip file in Documents");
  if (zip.uploadState !== "ready") throw new ToolInputError("That zip is still uploading");
  const entries = await asZipInput(async () =>
    zipEntries(await readFile(fileKey(input.id)), inflateRaw).map((entry) => ({ ...entry, path: entry.path.replace(/\\/g, "/") })),
  );
  const files = entries.filter((entry) => !entry.path.endsWith("/") && !JUNK.test(entry.path));
  if (files.length === 0) throw new ToolInputError("That zip has no files in it");
  if (files.length > UNZIP_MAX_FILES) throw new ToolInputError(`That zip holds ${files.length} files; the manager unzips up to ${UNZIP_MAX_FILES}`);
  const total = files.reduce((sum, entry) => sum + entry.size, 0);
  if (total > UNZIP_MAX_BYTES) throw new ToolInputError(`That zip unzips to ${Math.ceil(total / 1024 / 1024)} MB; the manager unzips up to ${UNZIP_MAX_BYTES / 1024 / 1024} MB`);
  const tooBig = files.find((entry) => entry.size > FILE_MAX_BYTES);
  if (tooBig) throw new ToolInputError(`${tooBig.path} is over ${FILE_MAX_BYTES / 1024 / 1024} MB, the most a file in Documents can be`);

  const folderName = (zip.name as string).replace(/\.zip$/i, "") || "Unzipped";
  const parentId = input.folderId ?? (zip.parentId as string | undefined) ?? null;
  const top = drive.items.idOf(await asToolInput(() => createDriveItem(drive, actions.askedBy, { kind: "folder", name: folderName, parentId })));
  // Recorded first, so Undo takes away whatever got made if a file fails part way.
  record(actions, { kind: "unzip", fields: { name: zip.name as string, folderName, files: files.length }, resultId: top });
  const folders = new Map<string, string>([["", top]]);
  const folderFor = async (path: string): Promise<string> => {
    const known = folders.get(path);
    if (known) return known;
    const slash = path.lastIndexOf("/");
    const parent = await folderFor(slash < 0 ? "" : path.slice(0, slash));
    const id = drive.items.idOf(await createDriveItem(drive, actions.askedBy, { kind: "folder", name: path.slice(slash + 1), parentId: parent }));
    folders.set(path, id);
    return id;
  };
  for (const entry of files) {
    const parts = entry.path.split("/").filter((part) => part && part !== "." && part !== "..");
    const name = parts.pop();
    if (!name) continue;
    const parentFolder = await folderFor(parts.join("/"));
    const bytes = await asZipInput(entry.read);
    await addStoredFile(drive, actions.askedBy, { name, parentId: parentFolder, mimeType: mimeTypeOf(name), bytes });
  }
  return { folderId: top, folderName, files: files.length };
}

/** Runs a zip read, passing what's wrong with the zip back to the model. */
async function asZipInput<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ZipError) throw new ToolInputError(error.message);
    throw error;
  }
}

// ---- Trackers ----

/** A tracker as text for the model: each row's id, tab, section and cells. */
export async function readTracker(actions: ActionContext, projectId: string | undefined): Promise<string> {
  const { space, role } = await trackerSpace(actions, projectId);
  const rows = await visibleTrackerRows(space, role);
  if (rows.length === 0) return "The tracker is empty.";
  return TRACKER_TABS.filter((tab) => can(role, tab, "view")).map((tab) => {
    const lines = rows
      .filter((row) => row.tab === tab)
      .map((row) => {
        const cells = columnsOf(row)
          .filter((column) => row.cells[column.id])
          .map((column) => `  ${column.id}: ${row.cells[column.id]}`);
        const extras = [row.ledBy && `  (section: led by ${row.ledBy})`, row.clientAnswer && `  client's answer: ${row.clientAnswer}`, row.taskId && `  task: ${row.taskId}`].filter(Boolean);
        return [`- row_id ${row.id}`, ...extras, ...cells].join("\n");
      });
    return [`## ${TRACKER_TEMPLATE[tab].label} (tab: ${tab})`, ...(lines.length ? lines : ["(no rows)"])].join("\n");
  }).join("\n\n");
}

export interface NewRow {
  tab: string;
  ledBy?: string;
  cells: Record<string, string>;
}

export async function addTrackerRows(actions: ActionContext, projectId: string | undefined, rows: NewRow[]): Promise<string> {
  const { space, role } = await trackerSpace(actions, projectId);
  const added: string[] = [];
  for (const row of rows) {
    if (!(TRACKER_TABS as readonly string[]).includes(row.tab)) throw new ToolInputError(`tab must be one of ${TRACKER_TABS.join(", ")}`);
    const made = await asToolInput(() => addTrackerRow(space, actions.askedBy, { tab: row.tab as TrackerTab, ledBy: row.ledBy ?? null, cells: row.cells }, role));
    record(actions, { kind: "tracker_row", fields: { tab: made.tab, name: made.cells.name, change: "added", projectId }, resultId: made.id });
    added.push(`"${made.cells.name}" row_id ${made.id}`);
  }
  return `Added ${added.length} row${added.length === 1 ? "" : "s"}: ${added.join("; ")}.`;
}

export async function updateTrackerRows(actions: ActionContext, projectId: string | undefined, rows: { rowId: string; cells: Record<string, string> }[]): Promise<string> {
  const { space, role } = await trackerSpace(actions, projectId);
  const current = new Map((await visibleTrackerRows(space, role)).map((row) => [row.id, row]));
  for (const { rowId, cells } of rows) {
    const before = current.get(rowId);
    if (!before) throw new ToolInputError(`The tracker has no row ${rowId}`);
    const after = await asToolInput(() => updateTrackerRow(space, actions.askedBy, rowId, { cells }, role));
    record(actions, { kind: "tracker_row", fields: { tab: after.tab, name: after.cells.name, change: "updated", projectId }, resultId: rowId, previous: before.cells });
  }
  return `Updated ${rows.length} row${rows.length === 1 ? "" : "s"}.`;
}

/** Fills an empty tracker from a tracker spreadsheet in the space's Documents. */
export async function importTracker(actions: ActionContext, projectId: string | undefined, documentId: string): Promise<string> {
  const { space, role } = await trackerSpace(actions, projectId);
  if ((await trackerRows(space)).length > 0) throw new ToolInputError("That tracker already has rows; add or update rows instead of importing over them");
  const { drive } = actions.space;
  const item = (await driveItems(drive)).find((candidate) => drive.items.idOf(candidate) === documentId && !actions.context.hiddenDocuments?.has(documentId));
  if (!item || item.mimeType !== XLSX_TYPE || item.uploadState !== "ready") throw new ToolInputError("document_id must be an uploaded .xlsx in Documents");
  const sheets = await readXlsxSheets(await readFile(fileKey(documentId)), inflateRaw);
  const rows: TrackerRowInput[] = trackerRowsFromSheets(sheets);
  if (rows.length === 0) throw new ToolInputError("That spreadsheet has no Programs, Operations or Assets sheets with rows");
  await asToolInput(() => replaceTracker(space, actions.askedBy, rows, role));
  record(actions, { kind: "tracker_import", fields: { document: item.name as string, rows: rows.length, projectId } });
  return `Imported ${rows.length} rows from "${item.name}". Call read_tracker to see them with their row ids.`;
}

// ---- Undo ----

/** Reverses one of a reply's actions, as `userId`, who must be able to make that change themselves. */
export async function undoAction(chatSpace: Space, action: StoredAction, userId: string): Promise<void> {
  if (action.status !== "done" || !action.resultId) throw conflict("That can't be undone");
  // Home's own: Areas and personal projects it made (HOME.md).
  if (action.kind === "area") return undoArea(chatSpace.ownerId as string, action.resultId);
  if (action.kind === "workspace") return undoWorkspace(userId, action.resultId);
  if (action.kind === "project" && action.fields.personal) return undoPersonalProject(chatSpace.ownerId as string, action.resultId);
  // Done by Home's manager in another space: undone there, by someone who can change it.
  const where = action.where ? /^(area|project|workspace):(.+)$/.exec(action.where) : null;
  const space = where ? (await spaceAccess(userId, where[1] as SpaceKind, where[2], "settings:view")).space : chatSpace;
  const projectId = action.fields.projectId as string | undefined;
  const target = projectId ? spaceFrom({ kind: "project", id: projectId, ownerId: null }) : space;
  const role = await roleInSpace(target, userId);
  if (!role) throw notFound(target.kind);
  const spaceRole = target === space ? role : await roleInSpace(space, userId);
  switch (action.kind) {
    case "task":
      assertMeets(role, "tasks:edit");
      return deleteTask(space.ownerId ? userPk(space.ownerId) : target.pk, action.resultId);
    case "task_update":
      assertMeets(role, "tasks:edit");
      return undoTaskUpdate(
        space.ownerId ? { pk: userPk(space.ownerId), userId: space.ownerId, actorUserId: userId } : { pk: target.pk, sharedProjectId: target.id, userId, actorUserId: userId },
        action,
      );
    case "note":
    case "report":
      assertMeets(spaceRole ?? role, "documents:edit");
      return deleteDriveItem(space.drive, action.resultId);
    case "note_append":
      assertMeets(spaceRole ?? role, "documents:edit");
      return undoNoteAppend(space, action, userId);
    case "report_attach":
      assertMeets(role, "tasks:edit");
      return undoReportAttach(action);
    case "folder":
      assertMeets(spaceRole ?? role, "documents:edit");
      return undoFolder(space, action.resultId);
    case "unzip":
      // The folder an unzip made goes with everything in it; the zip stays.
      assertMeets(spaceRole ?? role, "documents:edit");
      return deleteDriveItem(space.drive, action.resultId);
    case "move":
      assertMeets(spaceRole ?? role, "documents:edit");
      await updateDriveItem(space.drive, action.resultId, userId, { parentId: action.previous?.parentId || null });
      return;
    case "project":
      assertMeets(spaceRole ?? role, "projects:edit");
      return undoProject(action.resultId);
    case "tracker_row":
      if (action.fields.change === "added") return deleteTrackerRow(target, action.resultId, role);
      return undoRowUpdate(target, userId, action, role);
    default:
      throw conflict("That can't be undone");
  }
}

/** Text added to a note comes out again, but only while nobody's changed the note since. */
async function undoNoteAppend(space: Space, action: StoredAction, userId: string): Promise<void> {
  const note = await driveItem(space.drive, action.resultId!);
  const before = action.previous?.body ?? "";
  const added = String(action.fields.added);
  if (note.body !== (before ? `${before}\n${added}` : added)) throw conflict(`${action.fields.name} has changed since; edit it by hand instead`);
  await updateDriveItem(space.drive, action.resultId!, userId, { body: before });
}

/** A folder the manager made goes again, but only once it's empty: undo the moves into it first. */
async function undoFolder(space: Space, folderId: string): Promise<void> {
  if ((await driveItems(space.drive)).some((item) => item.parentId === folderId)) throw conflict("That folder has things in it; undo the moves into it first");
  await deleteDriveItem(space.drive, folderId);
}

/** A Project the manager made goes again, but only while nothing's been put in it. */
async function undoProject(projectId: string): Promise<void> {
  const items = await queryByPk(projectPk(projectId));
  const holdsWork = items.some((item) => item.sk !== METADATA_SK && !item.sk.startsWith(sortKeys.member.prefix));
  if (holdsWork) throw conflict("That Project has work in it now; delete it from its settings instead");
  await deleteSharedProject(projectId);
}

/** Puts a row's cells back as they were; columns it didn't have are cleared. */
async function undoRowUpdate(space: Space, userId: string, action: StoredAction, role: ProjectRole): Promise<void> {
  const previous = action.previous ?? {};
  const rows = await trackerRows(space);
  const row = rows.find((candidate) => candidate.id === action.resultId);
  if (!row) throw badRequest("That row is gone");
  const cells = Object.fromEntries(columnsOf(row).map((column) => [column.id, previous[column.id] ?? ""]));
  await updateTrackerRow(space, userId, row.id, { cells }, role);
}

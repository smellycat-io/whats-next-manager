import type { EpicRef } from "life-dashboard-shared-types";
import { type ProjectRole, can } from "./project-roles";
import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertIntegerInRange, assertIsoDate, assertOneOf, idListOf } from "../http/request-body";
import { queryTasks } from "./task-items";

/**
 * `Unsorted` holds tasks that haven't been sorted into an Area or project
 * yet; the dispatcher moves them out (see AGENT-WORKERS.md).
 */
export const TASK_STATUSES = ["Unsorted", "Backlog", "To Do", "In Progress", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/**
 * Machine progress for agent work, separate from `status` so the Kanban
 * stays meaningful to a human. Absent means the task isn't agent work.
 * `claimed` is only ever set by the claim endpoint.
 */
export const AGENT_STATES = ["queued", "claimed", "running", "needs_review", "done", "failed"] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export const TASK_SOURCES = ["phone", "web", "agent"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

/**
 * A task's 1–10 importance orders it within its project, and a subtask's
 * orders it within its task; 1 is highest and comes first. It never outranks the
 * Priority Ladder, which orders across projects and Areas.
 */
export const IMPORTANCE_MIN = 1;
export const IMPORTANCE_MAX = 10;

/**
 * How far ahead, in days, a deadline counts as due soon: it then outranks
 * importance, and an unassigned shared task due that soon reaches everyone
 * (ARCHITECTURE.md, COLLABORATION.md). The web app's ordering uses the same
 * window.
 */
export const SPRINT_WINDOW_DAYS = 14;

/** The last date (`YYYY-MM-DD`) inside the sprint window that starts on `today`. */
export function sprintWindowEnd(today: string): string {
  const end = new Date(`${today}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + SPRINT_WINDOW_DAYS);
  return end.toISOString().slice(0, 10);
}

/** A subtask works through the task's statuses, minus Unsorted: it's filed wherever its task is. */
export const SUBTASK_STATUSES = ["Backlog", "To Do", "In Progress", "Done"] as const;
export type SubtaskStatus = (typeof SUBTASK_STATUSES)[number];
const DEFAULT_SUBTASK_STATUS: SubtaskStatus = "To Do";

export interface Subtask {
  id: string;
  name: string;
  status: SubtaskStatus;
  /** Always `status === "Done"`, kept for clients that only read the checkbox. */
  completed: boolean;
  importance: number | null;
  deadline: string | null;
}

export interface TaskFields {
  name: string;
  /** null clears it on update, as for the dates, importance and assignee. */
  description: string | null;
  deadline: string | null;
  startDate: string | null;
  blockedByTaskIds: string[];
  projectId: string;
  areaIds: string[];
  priorityLevelId: string;
  importance: number | null;
  status: TaskStatus;
  completed: boolean;
  subtasks: Subtask[];
  /** The Lead (COLLABORATION.md, Task people). */
  assignedToUserId: string | null;
  /** Everyone else Involved, never the Lead. */
  involvedUserIds: string[];
  source: TaskSource;
  agentState: AgentState;
  /** Why the dispatcher filed it where it did, until the user answers its check. */
  filingReason: string | null;
  /** Dollars (BUDGETS.md); null clears. */
  estimatedCost: number | null;
  actualCost: number | null;
  /** The cost isn't known yet (an open question); stored only while true. */
  costUnknown: boolean | null;
  /** A Programs row on its project's tracker; null clears. */
  programId: string | null;
  /** A desk of its project or that Project's Workspace (DESKS.md); null clears. */
  deskId: string | null;
  /** An open epic of its Project's Workspace (EPICS.md); null clears. */
  epicId: string | null;
  /** On update only, for a Workspace Project's task: where it goes (LIST.md); stored with the status that place gives. */
  place: string;
  /** A Workspace Project's task: the sprint whose planning last reviewed it (SPRINT-PLANNING.md), or null. */
  reviewedFor: string | null;
}

/** Sort-key prefix shared by one task's TASK_UPDATE items, which sort by time. */
export function taskUpdatesPrefix(taskId: string): string {
  return sortKeys.taskUpdate.for(`${taskId}#`);
}

/**
 * Adds an entry to a task's progress log (AGENT-WORKERS.md), bumping the
 * task so clients polling with updatedSince see it. `extra` is a report
 * update's note (DESKS.md).
 */
export async function addTaskUpdate(pk: string, taskId: string, entry: { kind: string; text: string; actorUserId: string }, extra: Record<string, unknown> = {}): Promise<TableItem> {
  const taskSk = sortKeys.task.for(taskId);
  if (!(await getItem(pk, taskSk))) throw notFound("Task");
  const now = new Date().toISOString();
  const item: TableItem = {
    pk,
    // The random suffix keeps two updates in the same millisecond apart.
    sk: `${taskUpdatesPrefix(taskId)}${now}#${randomUUID().slice(0, 8)}`,
    type: "TASK_UPDATE",
    taskId,
    ...entry,
    ...extra,
    createdAt: now,
  };
  await putItem(item);
  await updateItem(pk, taskSk, { updatedAt: now });
  return item;
}

/** A new task with no Area or project hasn't been sorted yet. */
export function defaultStatusFor(task: Partial<TaskFields>): TaskStatus {
  return (task.areaIds?.length ?? 0) > 0 || task.projectId ? "Backlog" : "Unsorted";
}

/** Rejects an importance outside 1–10. Absent or null (clearing it) passes. */
export function assertValidImportance(value: unknown, fieldName = "importance"): void {
  assertIntegerInRange(value ?? undefined, IMPORTANCE_MIN, IMPORTANCE_MAX, fieldName);
}

/**
 * Validates a client's subtask list and returns it as stored: an id for
 * each new subtask, a default status, and `completed` matching the status.
 * The client always sends the whole list.
 */
export function normalizeSubtasks(value: unknown): Subtask[] {
  if (!Array.isArray(value)) throw badRequest("subtasks must be a list");
  return value.map((raw: Partial<Subtask>, index) => {
    const field = (name: string) => `subtasks[${index}].${name}`;
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    if (!name) throw badRequest(`${field("name")} is required`);
    assertOneOf(raw.status, SUBTASK_STATUSES, field("status"));
    assertValidImportance(raw.importance, field("importance"));
    assertIsoDate(raw.deadline ?? undefined, field("deadline"));
    const status = raw.status ?? DEFAULT_SUBTASK_STATUS;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : randomUUID(),
      name,
      status,
      completed: status === "Done",
      importance: raw.importance ?? null,
      deadline: raw.deadline ?? null,
    };
  });
}

/**
 * Checks a task's blockers and returns them without repeats: other tasks
 * in the same partition (`pk`), none of which already waits on this one,
 * directly or through others, since then neither could ever start.
 * `taskId` is null for a new task, which nothing can wait on yet.
 */
export async function validBlockers(pk: string, taskId: string | null, value: unknown): Promise<string[]> {
  const ids = idListOf(value, "blockedByTaskIds must be a list of task ids");
  if (ids.length === 0) return ids;
  if (taskId && ids.includes(taskId)) throw badRequest("A task can't be blocked by itself");

  const items = await queryTasks(pk);
  const blockersOf = new Map(items.map((item) => [sortKeys.task.idOf(item), blockerIdsOf(item)]));
  const unknown = ids.find((id) => !blockersOf.has(id));
  if (unknown) throw badRequest(`blockedByTaskIds has no task ${unknown}`);
  if (taskId && waitsOn(ids, taskId, blockersOf)) {
    throw badRequest("That blocker already waits on this task, so neither could start");
  }
  return ids;
}

/** Whether any of `ids`, or anything they wait on in turn, is `target`. */
function waitsOn(ids: string[], target: string, blockersOf: Map<string, string[]>): boolean {
  const seen = new Set<string>();
  const pending = [...ids];
  while (pending.length > 0) {
    const id = pending.pop() as string;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...(blockersOf.get(id) ?? []));
  }
  return false;
}

function blockerIdsOf(item: TableItem): string[] {
  return (item.blockedByTaskIds as string[] | undefined) ?? [];
}

/**
 * Why a task can't be worked on yet, or null if it can: its start date is
 * still ahead (`today` is a UTC date; no time zone is stored), or a
 * blocker isn't done. A blocker deleted since no longer holds it up.
 */
export async function notReadyReason(pk: string, item: TableItem, today: string): Promise<string | null> {
  if (typeof item.startDate === "string" && item.startDate > today) return `Task can't start until ${item.startDate}`;
  for (const blockerId of blockerIdsOf(item)) {
    const blocker = await getItem(pk, sortKeys.task.for(blockerId));
    if (blocker && !blocker.completed) return `Task is waiting on "${blocker.name}"`;
  }
  return null;
}

/** A stored subtask, filling in fields that subtasks saved before they had a status lack. */
function toSubtask(item: Partial<Subtask>): Subtask {
  const status = item.status ?? (item.completed ? "Done" : DEFAULT_SUBTASK_STATUS);
  return {
    id: item.id ?? "",
    name: item.name ?? "",
    status,
    completed: status === "Done",
    importance: item.importance ?? null,
    deadline: item.deadline ?? null,
  };
}

/** A task's costs, which belong to the Budget section (PERMISSIONS.md). */
export const COST_FIELDS = ["estimatedCost", "actualCost", "costUnknown"] as const;

/** The task as someone with `role` may see it: its costs only if they can see the budget. */
export function withoutHiddenCosts(item: TableItem, role: ProjectRole | undefined): TableItem {
  if (can(role, "budget", "view")) return item;
  const { estimatedCost: _estimated, actualCost: _actual, costUnknown: _unknown, ...rest } = item;
  return rest as TableItem;
}

export function toTask(item: TableItem) {
  return {
    id: sortKeys.task.idOf(item),
    projectId: item.projectId ?? null,
    name: item.name,
    description: item.description ?? null,
    deadline: item.deadline ?? null,
    startDate: item.startDate ?? null,
    blockedByTaskIds: blockerIdsOf(item),
    waitsOnEpics: (item.waitsOnEpics as EpicRef[] | undefined) ?? [],
    priorityLevelId: item.priorityLevelId ?? null,
    importance: item.importance ?? null,
    areaIds: (item.areaIds as string[] | undefined) ?? [],
    status: (item.status as TaskStatus | undefined) ?? "Backlog",
    completed: item.completed ?? false,
    subtasks: ((item.subtasks as Partial<Subtask>[] | undefined) ?? []).map(toSubtask),
    // Never set yet — Google Calendar integration isn't built (see
    // ARCHITECTURE.md Task -> Calendar sync). Field exists so the shape
    // doesn't need to change when that lands.
    linkedCalendarEventId: item.linkedCalendarEventId ?? null,
    assignedToUserId: item.assignedToUserId ?? null,
    involvedUserIds: item.involvedUserIds ?? [],
    source: item.source ?? null,
    createdAt: item.createdAt ?? null,
    updatedAt: item.updatedAt ?? null,
    completedAt: item.completed ? (item.completedAt ?? item.updatedAt ?? null) : null,
    createdBy: item.createdBy ?? null,
    agentState: item.agentState ?? null,
    filingReason: item.filingReason ?? null,
    estimatedCost: (item.estimatedCost as number | undefined) ?? null,
    actualCost: (item.actualCost as number | undefined) ?? null,
    costUnknown: item.costUnknown === true,
    programId: (item.programId as string | undefined) ?? null,
    deskId: (item.deskId as string | undefined) ?? null,
    epicId: (item.epicId as string | undefined) ?? null,
    place: (item.place as string | undefined) ?? null,
    rolledOverFrom: (item.rolledOverFrom as string | null | undefined) ?? null,
    reviewedFor: (item.reviewedFor as string | undefined) ?? null,
    ...(typeof item.reportId === "string" && { reportId: item.reportId }),
    agentClaimedBy: item.agentClaimedBy ?? null,
    agentClaimedAt: item.agentClaimedAt ?? null,
    agentHeartbeatAt: item.agentHeartbeatAt ?? null,
  };
}

/** Deletes a task and its progress log, so no TASK_UPDATE items outlive it. */
export async function deleteTask(pk: string, taskId: string): Promise<void> {
  if (!(await deleteItem(pk, sortKeys.task.for(taskId)))) throw notFound("Task");
  const updates = await queryByPk(pk, taskUpdatesPrefix(taskId));
  await Promise.all(updates.map((update) => deleteItem(pk, update.sk)));
}

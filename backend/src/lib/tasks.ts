import { randomUUID } from "crypto";
import { TableItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { assertIntegerInRange, assertIsoDate, assertOneOf } from "../http/request-body";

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
  description: string;
  deadline: string;
  projectId: string;
  areaIds: string[];
  priorityLevelId: string;
  importance: number;
  status: TaskStatus;
  completed: boolean;
  subtasks: Subtask[];
  assignedToUserId: string;
  source: TaskSource;
  agentState: AgentState;
}

/** Sort-key prefix shared by one task's TASK_UPDATE items, which sort by time. */
export function taskUpdatesPrefix(taskId: string): string {
  return sortKeys.taskUpdate.for(`${taskId}#`);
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

export function toTask(item: TableItem) {
  return {
    id: sortKeys.task.idOf(item),
    projectId: item.projectId ?? null,
    name: item.name,
    description: item.description ?? null,
    deadline: item.deadline ?? null,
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
    source: item.source ?? null,
    createdAt: item.createdAt ?? null,
    updatedAt: item.updatedAt ?? null,
    createdBy: item.createdBy ?? null,
    agentState: item.agentState ?? null,
    agentClaimedBy: item.agentClaimedBy ?? null,
    agentClaimedAt: item.agentClaimedAt ?? null,
    agentHeartbeatAt: item.agentHeartbeatAt ?? null,
  };
}

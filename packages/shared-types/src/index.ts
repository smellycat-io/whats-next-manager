// Entity shapes as the API returns them (see DATA-MODEL.md), shared by
// apps/web and, later, apps/mobile. Only the entities a client uses so
// far are here; the rest are added with the screens that need them.

/** Kanban columns, in order. `Unsorted` holds tasks the dispatcher hasn't filed yet. */
export const TASK_STATUSES = ["Unsorted", "Backlog", "To Do", "In Progress", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Agent work progress, separate from `status` (see AGENT-WORKERS.md). */
export const AGENT_STATES = ["queued", "claimed", "running", "needs_review", "done", "failed"] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export type TaskSource = "phone" | "web" | "agent";

export interface Subtask {
  id: string;
  name: string;
  completed: boolean;
}

export interface Task {
  id: string;
  projectId: string | null;
  name: string;
  description: string | null;
  deadline: string | null;
  priorityLevelId: string | null;
  areaIds: string[];
  status: TaskStatus;
  completed: boolean;
  subtasks: Subtask[];
  linkedCalendarEventId: string | null;
  assignedToUserId: string | null;
  source: TaskSource | null;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
  agentState: AgentState | null;
  agentClaimedBy: string | null;
  agentClaimedAt: string | null;
  agentHeartbeatAt: string | null;
}

/** The fields a client may send when creating or updating a task. */
export type TaskInput = Partial<
  Pick<
    Task,
    "name" | "description" | "deadline" | "projectId" | "areaIds" | "priorityLevelId" | "status" | "completed" | "source" | "agentState"
  >
>;

export type TaskUpdateKind = "progress" | "result" | "error";

/** One entry in a task's progress log. */
export interface TaskUpdate {
  id: string;
  taskId: string;
  kind: TaskUpdateKind;
  text: string;
  actorUserId: string;
  createdAt: string;
}

export type AreaKind = "life" | "work" | "project";

export interface Area {
  id: string;
  name: string;
  kind: AreaKind;
  defaultPriorityLevelId: string;
  sharedWorkspaceId: string | null;
}

export interface Project {
  id: string;
  name: string;
  areaIds: string[];
  isWorkRole: boolean;
  marketRateMin: number | null;
  marketRateMax: number | null;
}

/** The fields a client sends to create an Area. */
export type AreaInput = Pick<Area, "name" | "kind" | "defaultPriorityLevelId">;

/** The fields a client sends to create a project. */
export type ProjectInput = Pick<Project, "name" | "areaIds">;

/** A rung on the Priority Ladder; lower `order` is more urgent. */
export interface PriorityLevel {
  id: string;
  name: string;
  order: number;
}

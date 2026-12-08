import { TASK_STATUSES, type AgentState, type Subtask, type Task, type TaskInput, type TaskStatus } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import type { TaskDirectory } from "./directory";

export const NO_PROJECT = "No project";

export interface ProjectGroup {
  name: string;
  tasks: Task[];
}

// Sort after every real date and every priority, so items without one come last.
const NO_DEADLINE = "\uffff";
const NO_IMPORTANCE = Number.MAX_SAFE_INTEGER;

/** Priority 1 first, 10 last; none sorts after every number. */
function byImportance(a: { importance: number | null }, b: { importance: number | null }): number {
  return (a.importance ?? NO_IMPORTANCE) - (b.importance ?? NO_IMPORTANCE);
}

function byDeadline(a: { deadline: string | null }, b: { deadline: string | null }): number {
  return (a.deadline ?? NO_DEADLINE).localeCompare(b.deadline ?? NO_DEADLINE);
}

/** How far ahead a deadline starts to outrank importance (ARCHITECTURE.md). */
export const SPRINT_WINDOW_DAYS = 14;

/** The last date inside the sprint window that starts on `today` (`YYYY-MM-DD`). */
export function sprintWindowEnd(today: string): string {
  const [year, month, day] = today.split("-").map(Number);
  return localToday(new Date(year, month - 1, day + SPRINT_WINDOW_DAYS));
}

/**
 * Priority Ladder position first, so nothing lifts a task past another
 * project's or Area's level. Within a level, tasks due inside the sprint
 * window (overdue included) come first, nearest deadline first; the rest
 * follow by importance, then the nearest deadline, then name.
 */
export function sortForList(tasks: Task[], directory: TaskDirectory, today: string = localToday()): Task[] {
  const windowEnd = sprintWindowEnd(today);
  const isDueSoon = (task: Task) => task.deadline !== null && task.deadline <= windowEnd;
  return [...tasks].sort(
    (a, b) =>
      directory.ladderPosition(a) - directory.ladderPosition(b) ||
      Number(isDueSoon(b)) - Number(isDueSoon(a)) ||
      (isDueSoon(a) ? byDeadline(a, b) : 0) ||
      byImportance(a, b) ||
      byDeadline(a, b) ||
      a.name.localeCompare(b.name),
  );
}

/** Within a task: importance, then the nearest deadline; otherwise the order they were added. */
export function sortSubtasks(subtasks: Subtask[]): Subtask[] {
  return [...subtasks].sort((a, b) => byImportance(a, b) || byDeadline(a, b));
}

/** The List view: sorted tasks grouped by project, with standalone tasks last. */
export function groupByProject(tasks: Task[], directory: TaskDirectory): ProjectGroup[] {
  const groups = new Map<string, Task[]>();
  for (const task of sortForList(tasks, directory)) {
    const name = directory.projectName(task) ?? NO_PROJECT;
    groups.set(name, [...(groups.get(name) ?? []), task]);
  }
  return [...groups.entries()]
    .map(([name, groupTasks]) => ({ name, tasks: groupTasks }))
    .sort((a, b) => Number(a.name === NO_PROJECT) - Number(b.name === NO_PROJECT) || a.name.localeCompare(b.name));
}

/** The Kanban view: every status column, each sorted like the list. */
export function groupByStatus(tasks: Task[], directory: TaskDirectory): Record<TaskStatus, Task[]> {
  const columns = Object.fromEntries(TASK_STATUSES.map((status) => [status, [] as Task[]])) as Record<TaskStatus, Task[]>;
  for (const task of sortForList(tasks, directory)) columns[task.status].push(task);
  return columns;
}

/** Moving a card to Done completes the task, and moving it out reopens it (ARCHITECTURE.md). */
export function statusChange(status: TaskStatus): TaskInput {
  return { status, completed: status === "Done" };
}

const ACTIVE_AGENT_STATES: ReadonlySet<AgentState> = new Set(["queued", "claimed", "running"]);

/** Whether an agent is waiting on or working on the task, so its progress is worth polling. */
export function hasActiveAgent(task: Task): boolean {
  return task.agentState !== null && ACTIVE_AGENT_STATES.has(task.agentState);
}

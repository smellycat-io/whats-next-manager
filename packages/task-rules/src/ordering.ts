import type { AgentState, Subtask, Task, TaskInput, TaskStatus } from "life-dashboard-shared-types";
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

/** The List view: sorted tasks (in the person's own order, if they set one) grouped by project, with standalone tasks last. */
export function groupByProject(tasks: Task[], directory: TaskDirectory, order?: readonly string[]): ProjectGroup[] {
  const groups = new Map<string, Task[]>();
  for (const task of withManualOrder(sortForList(tasks, directory), order)) {
    const name = directory.projectName(task) ?? NO_PROJECT;
    groups.set(name, [...(groups.get(name) ?? []), task]);
  }
  return [...groups.entries()]
    .map(([name, groupTasks]) => ({ name, tasks: groupTasks }))
    .sort((a, b) => Number(a.name === NO_PROJECT) - Number(b.name === NO_PROJECT) || a.name.localeCompare(b.name));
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

/**
 * A person's own order for a list (ARCHITECTURE.md, Reordering by hand):
 * the task ids as they last dragged them, stored for them alone, so a
 * teammate's view never changes. Tasks with a place in it keep that order
 * among themselves, in the slots those tasks hold in the default order;
 * every other task, one added since included, keeps its default place.
 * With no order, the default order as it is.
 */
export function withManualOrder<T extends { id: string }>(sorted: T[], order: readonly string[] | undefined): T[] {
  if (!order?.length) return sorted;
  const rank = new Map(order.map((id, index) => [id, index]));
  const placed = sorted.filter((task) => rank.has(task.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  let next = 0;
  return sorted.map((task) => (rank.has(task.id) ? placed[next++] : task));
}

/** Where a dragged task lands: just before or just after another task, or (null) at the very end. */
export type DropTarget = { before: string } | { after: string } | null;

/**
 * The list's new order after dragging `taskId` to `target`, from the order
 * it shows now (`shown`, every task in the list, manual order applied).
 * Every task in it then has a place, so the order sticks as dragged.
 */
export function placeTask(shown: readonly string[], taskId: string, target: DropTarget): string[] {
  const rest = shown.filter((id) => id !== taskId);
  if (target === null) return [...rest, taskId];
  const anchor = "before" in target ? target.before : target.after;
  const index = rest.indexOf(anchor);
  if (index < 0) return [...rest, taskId];
  rest.splice("before" in target ? index : index + 1, 0, taskId);
  return rest;
}

/** Whether a view follows the person's own order: the default sort, not grouped by person (which shows everyone's work as is). */
export function followsManualOrder(sort: string, grouping: string | null): boolean {
  return sort === "priority" && grouping !== "person";
}

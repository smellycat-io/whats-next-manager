import { TASK_STATUSES, type AgentState, type Task, type TaskInput, type TaskStatus } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

export const NO_PROJECT = "No project";

export interface ProjectGroup {
  name: string;
  tasks: Task[];
}

/** Priority Ladder position first, then the nearest deadline, then name. */
export function sortForList(tasks: Task[], directory: TaskDirectory): Task[] {
  return [...tasks].sort(
    (a, b) =>
      directory.ladderPosition(a) - directory.ladderPosition(b) ||
      (a.deadline ?? "￿").localeCompare(b.deadline ?? "￿") ||
      a.name.localeCompare(b.name),
  );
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

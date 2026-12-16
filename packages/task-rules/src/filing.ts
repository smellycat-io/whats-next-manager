import type { Task, TaskInput } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

/**
 * "Did I file this right?" (AGENT-WORKERS.md, Filing checks): the tasks
 * the dispatcher filed that the user hasn't answered yet. Answering, or
 * moving the task, teaches the dispatcher.
 */
export function tasksToCheck(tasks: Task[]): Task[] {
  return tasks.filter((task) => task.filingReason && !task.completed);
}

/** Somewhere a personal task can be moved: one of the user's own projects, or an Area. */
export interface MoveTarget {
  kind: "project" | "area";
  id: string;
  name: string;
}

/** Projects first, then Areas, each by name. */
export function moveTargets(directory: TaskDirectory): MoveTarget[] {
  return [
    ...directory.personalProjectsByName().map((project) => ({ kind: "project" as const, id: project.id, name: project.name })),
    ...directory.areasByName().map((area) => ({ kind: "area" as const, id: area.id, name: area.name })),
  ];
}

/** Confirms the dispatcher's guess. */
export const CONFIRM_FILING: TaskInput = { filingReason: null };

/** Files a task under exactly one project (whose Areas it inherits) or one Area. */
export function moveTo(target: Pick<MoveTarget, "kind" | "id">): TaskInput {
  return target.kind === "project" ? { projectId: target.id, areaIds: [] } : { projectId: null, areaIds: [target.id] };
}

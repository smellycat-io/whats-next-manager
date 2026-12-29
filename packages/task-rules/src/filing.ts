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

/** One Area on a task's Areas choice: on when the task is in it; `from` names the project it comes with, which can't be unticked. */
export interface AreaChoice {
  id: string;
  name: string;
  on: boolean;
  from: string | null;
}

/**
 * The Areas a task can be put in, by name (AREAS.md, Tasks). Only for a
 * personal task the person can edit: Areas are personal, and a shared
 * task's people all see the same one, so it keeps its project's.
 */
export function areaChoices(task: Task, directory: TaskDirectory): AreaChoice[] {
  if (!directory.canEdit(task) || directory.sharedProjectOf(task)) return [];
  const inherited = directory.inheritedAreaId(task);
  const project = task.projectId ? directory.project(task.projectId)?.name ?? null : null;
  return directory.areasByName().map(({ id, name }) => ({
    id,
    name,
    on: id === inherited || task.areaIds.includes(id),
    from: id === inherited ? project : null,
  }));
}

/** The task's own Area tags with one ticked or unticked. */
export function toggledArea(task: Pick<Task, "areaIds">, areaId: string): TaskInput {
  return { areaIds: task.areaIds.includes(areaId) ? task.areaIds.filter((id) => id !== areaId) : [...task.areaIds, areaId] };
}

import type { Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

/**
 * A list of tasks: everything in the user's own view, the shared tasks
 * that reach them ("My tasks"), the ones still waiting to be sorted, or one
 * Area's, project's or Workspace's. The web app picks one from its sidebar;
 * the phone swipes between them.
 */
export type TaskFilter =
  | { kind: "all" }
  | { kind: "mine" }
  | { kind: "unsorted" }
  | { kind: "area"; id: string }
  | { kind: "project"; id: string }
  | { kind: "workspace"; id: string };

export const ALL_TASKS: TaskFilter = { kind: "all" };
export const MY_TASKS: TaskFilter = { kind: "mine" };
export const UNSORTED_TASKS: TaskFilter = { kind: "unsorted" };

/** A string naming the filter, for comparing filters and remembering them. */
export function filterKey(filter: TaskFilter): string {
  return "id" in filter ? `${filter.kind}/${filter.id}` : filter.kind;
}

export function isSameFilter(a: TaskFilter, b: TaskFilter): boolean {
  return filterKey(a) === filterKey(b);
}

/** An Area matches the tasks filed under it, directly or through their project. */
export function matchesFilter(task: Task, filter: TaskFilter, directory: TaskDirectory): boolean {
  if (filter.kind === "project") return task.projectId === filter.id;
  if (filter.kind === "area") return directory.effectiveAreaIds(task).includes(filter.id);
  if (filter.kind === "mine") return directory.sharedProjectOf(task) !== undefined;
  if (filter.kind === "workspace") return directory.sharedProjectOf(task)?.workspaceId === filter.id;
  if (filter.kind === "unsorted") return task.status === "Unsorted";
  return true;
}

/** The filter's title; "To-Dos" when it shows everything or its Area, project or Workspace is unknown. */
export function filterTitle(filter: TaskFilter, directory: TaskDirectory): string {
  if (filter.kind === "area") return directory.area(filter.id)?.name ?? "To-Dos";
  if (filter.kind === "project") return directory.project(filter.id)?.name ?? "To-Dos";
  if (filter.kind === "mine") return "My tasks";
  if (filter.kind === "unsorted") return "Unsorted";
  if (filter.kind === "workspace") return directory.workspace(filter.id)?.name ?? "To-Dos";
  return "To-Dos";
}

/**
 * The phone's swipeable lists, before ordering by visits: everything, each
 * Workspace, each Area, then Unsorted.
 */
export function swipeLists(directory: TaskDirectory): TaskFilter[] {
  return [
    ALL_TASKS,
    ...directory.workspacesByName().map((workspace) => ({ kind: "workspace" as const, id: workspace.id })),
    ...directory.areasByName().map((area) => ({ kind: "area" as const, id: area.id })),
    UNSORTED_TASKS,
  ];
}

/**
 * Most visited first; lists never visited keep their place after them.
 * Sorting is stable, so ties keep `lists`' order.
 */
export function byMostVisited(lists: TaskFilter[], visits: Record<string, number>): TaskFilter[] {
  return [...lists].sort((a, b) => (visits[filterKey(b)] ?? 0) - (visits[filterKey(a)] ?? 0));
}

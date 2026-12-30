import type { Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

/**
 * A list of tasks: everything in the user's own view, the shared tasks
 * assigned to them ("My tasks"), the ones still waiting to be sorted, or one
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

/** Whether a task is assigned to this person; a personal task, and an unassigned shared one, are no one's. */
export function isAssignedTo(task: Task, userId: string | null): boolean {
  return userId !== null && task.assignedToUserId === userId;
}

/**
 * An Area matches the tasks filed under it, directly or through their
 * project. My tasks matches only the tasks assigned to `userId`, the
 * signed-in person (COLLABORATION.md); without it nothing matches.
 */
export function matchesFilter(task: Task, filter: TaskFilter, directory: TaskDirectory, userId: string | null = null): boolean {
  if (filter.kind === "project") return task.projectId === filter.id;
  if (filter.kind === "area") return directory.effectiveAreaIds(task).includes(filter.id);
  if (filter.kind === "mine") return isAssignedTo(task, userId);
  if (filter.kind === "workspace") return directory.sharedProjectOf(task)?.workspaceId === filter.id;
  if (filter.kind === "unsorted") return task.status === "Unsorted";
  return true;
}

/** One part of an Area's tasks (AREAS.md): a Workspace or project filed under it, or the rest. */
export interface AreaPart {
  key: string;
  label: string;
  /** Whether one of the Area's tasks is in this part. */
  matches: (task: Task) => boolean;
}

/**
 * What an Area's tasks divide into, for its sprint lists and its Show
 * choice: each Workspace and project filed under it, then "Not in a
 * project" for the rest (its own tasks). Meant for tasks already in the
 * Area.
 */
export function areaParts(areaId: string, directory: TaskDirectory): AreaPart[] {
  const { workspaces, projects } = directory.filedInArea(areaId);
  const filed: AreaPart[] = [
    ...workspaces.map((workspace) => ({ kind: "workspace" as const, id: workspace.id, name: workspace.name })),
    ...projects.map((project) => ({ kind: "project" as const, id: project.id, name: project.name })),
  ].map(({ name, ...filter }) => ({ key: filterKey(filter), label: name, matches: (task: Task) => matchesFilter(task, filter, directory) }));
  return [...filed, { key: NOT_IN_A_PROJECT, label: "Not in a project", matches: (task) => !filed.some((part) => part.matches(task)) }];
}

/** The key of an Area's own tasks, in no project filed under it. */
export const NOT_IN_A_PROJECT = "not-in-a-project";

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

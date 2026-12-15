import type { Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";

/**
 * Which tasks the To-Dos page shows, chosen from the sidebar: everything
 * in the user's own view, the shared tasks that reach them ("My tasks"),
 * or one Area's, project's or Workspace's.
 */
export type TaskFilter =
  | { kind: "all" }
  | { kind: "mine" }
  | { kind: "area"; id: string }
  | { kind: "project"; id: string }
  | { kind: "workspace"; id: string };

export const ALL_TASKS: TaskFilter = { kind: "all" };
export const MY_TASKS: TaskFilter = { kind: "mine" };

// Kept in the URL fragment, so sidebar entries are plain links and Back works.
const HASH_PATTERN = /^#(area|project|workspace)\/(.+)$/;
const MY_TASKS_HASH = "#mine";

export function filterFromHash(hash: string): TaskFilter {
  if (hash === MY_TASKS_HASH) return MY_TASKS;
  const match = HASH_PATTERN.exec(hash);
  if (!match) return ALL_TASKS;
  return { kind: match[1] as "area" | "project" | "workspace", id: decodeURIComponent(match[2]) };
}

export function hashFor(filter: TaskFilter): string {
  if (filter.kind === "all") return "#todos";
  if (filter.kind === "mine") return MY_TASKS_HASH;
  return `#${filter.kind}/${encodeURIComponent(filter.id)}`;
}

/** An Area matches the tasks filed under it, directly or through their project. */
export function matchesFilter(task: Task, filter: TaskFilter, directory: TaskDirectory): boolean {
  if (filter.kind === "project") return task.projectId === filter.id;
  if (filter.kind === "area") return directory.effectiveAreaIds(task).includes(filter.id);
  if (filter.kind === "mine") return directory.sharedProjectOf(task) !== undefined;
  if (filter.kind === "workspace") return directory.sharedProjectOf(task)?.workspaceId === filter.id;
  return true;
}

/** The page title for a filter; "To-Dos" when it shows everything or its Area or project is unknown. */
export function filterTitle(filter: TaskFilter, directory: TaskDirectory): string {
  if (filter.kind === "area") return directory.area(filter.id)?.name ?? "To-Dos";
  if (filter.kind === "project") return directory.project(filter.id)?.name ?? "To-Dos";
  if (filter.kind === "mine") return "My tasks";
  if (filter.kind === "workspace") return directory.workspace(filter.id)?.name ?? "To-Dos";
  return "To-Dos";
}

export function isSameFilter(a: TaskFilter, b: TaskFilter): boolean {
  return hashFor(a) === hashFor(b);
}

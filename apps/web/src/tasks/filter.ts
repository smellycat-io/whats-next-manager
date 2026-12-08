import type { Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

/** Which tasks the To-Dos page shows, chosen from the sidebar. */
export type TaskFilter = { kind: "all" } | { kind: "area"; id: string } | { kind: "project"; id: string };

export const ALL_TASKS: TaskFilter = { kind: "all" };

// Kept in the URL fragment, so sidebar entries are plain links and Back works.
const HASH_PATTERN = /^#(area|project)\/(.+)$/;

export function filterFromHash(hash: string): TaskFilter {
  const match = HASH_PATTERN.exec(hash);
  if (!match) return ALL_TASKS;
  return { kind: match[1] as "area" | "project", id: decodeURIComponent(match[2]) };
}

export function hashFor(filter: TaskFilter): string {
  return filter.kind === "all" ? "#todos" : `#${filter.kind}/${encodeURIComponent(filter.id)}`;
}

/** An Area matches the tasks filed under it, directly or through their project. */
export function matchesFilter(task: Task, filter: TaskFilter, directory: TaskDirectory): boolean {
  if (filter.kind === "project") return task.projectId === filter.id;
  if (filter.kind === "area") return directory.effectiveAreaIds(task).includes(filter.id);
  return true;
}

/** The page title for a filter; "To-Dos" when it shows everything or its Area or project is unknown. */
export function filterTitle(filter: TaskFilter, directory: TaskDirectory): string {
  if (filter.kind === "area") return directory.area(filter.id)?.name ?? "To-Dos";
  if (filter.kind === "project") return directory.project(filter.id)?.name ?? "To-Dos";
  return "To-Dos";
}

export function isSameFilter(a: TaskFilter, b: TaskFilter): boolean {
  return a.kind === b.kind && (a.kind === "all" || a.id === (b as { id: string }).id);
}

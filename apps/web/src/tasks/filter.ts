import { ALL_TASKS, MY_TASKS, type TaskFilter } from "life-dashboard-task-rules";

// The filters themselves are shared with the phone (task-rules); the web
// app keeps the chosen one in the URL fragment, so sidebar entries are
// plain links and Back works.
export { ALL_TASKS, MY_TASKS, filterTitle, isSameFilter, matchesFilter, type TaskFilter } from "life-dashboard-task-rules";

// A space's page, or one of its desks' pages (DESKS.md): #project/<id>/desk/<deskId>.
const HASH_PATTERN = /^#(area|project|workspace)\/([^/]+)(?:\/desk\/([^/]+))?$/;
const MY_TASKS_HASH = "#mine";
const UNSORTED_HASH = "#unsorted";

export function filterFromHash(hash: string): TaskFilter {
  if (hash === MY_TASKS_HASH) return MY_TASKS;
  if (hash === UNSORTED_HASH) return { kind: "unsorted" };
  const match = HASH_PATTERN.exec(hash);
  if (!match) return ALL_TASKS;
  return { kind: match[1] as "area" | "project" | "workspace", id: decodeURIComponent(match[2]) };
}

/** The desk a desk page's address names, or null on any other page. */
export function deskFromHash(hash: string): string | null {
  const desk = HASH_PATTERN.exec(hash)?.[3];
  return desk ? decodeURIComponent(desk) : null;
}

/** A desk's page, under its Workspace's or project's. */
export function deskHash(space: { kind: "workspace" | "project"; id: string }, deskId: string): string {
  return `${hashFor(space)}/desk/${encodeURIComponent(deskId)}`;
}

export function hashFor(filter: TaskFilter): string {
  if (filter.kind === "all") return "#todos";
  if (filter.kind === "mine") return MY_TASKS_HASH;
  if (filter.kind === "unsorted") return UNSORTED_HASH;
  return `#${filter.kind}/${encodeURIComponent(filter.id)}`;
}

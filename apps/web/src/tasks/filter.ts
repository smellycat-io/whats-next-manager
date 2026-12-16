import { ALL_TASKS, MY_TASKS, type TaskFilter } from "life-dashboard-task-rules";

// The filters themselves are shared with the phone (task-rules); the web
// app keeps the chosen one in the URL fragment, so sidebar entries are
// plain links and Back works.
export { ALL_TASKS, MY_TASKS, filterTitle, isSameFilter, matchesFilter, type TaskFilter } from "life-dashboard-task-rules";

const HASH_PATTERN = /^#(area|project|workspace)\/(.+)$/;
const MY_TASKS_HASH = "#mine";
const UNSORTED_HASH = "#unsorted";

export function filterFromHash(hash: string): TaskFilter {
  if (hash === MY_TASKS_HASH) return MY_TASKS;
  if (hash === UNSORTED_HASH) return { kind: "unsorted" };
  const match = HASH_PATTERN.exec(hash);
  if (!match) return ALL_TASKS;
  return { kind: match[1] as "area" | "project" | "workspace", id: decodeURIComponent(match[2]) };
}

export function hashFor(filter: TaskFilter): string {
  if (filter.kind === "all") return "#todos";
  if (filter.kind === "mine") return MY_TASKS_HASH;
  if (filter.kind === "unsorted") return UNSORTED_HASH;
  return `#${filter.kind}/${encodeURIComponent(filter.id)}`;
}

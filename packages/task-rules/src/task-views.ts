import type { Task } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import type { TaskDirectory } from "./directory";
import { dueLabel } from "./due";

/* List and Kanban's controls (ARCHITECTURE.md, To-Dos view switcher). */

export const TASK_SORTS = [
  { key: "priority", label: "Priority (P1 first)" },
  { key: "soonest", label: "Deadline (soonest first)" },
  { key: "furthest", label: "Deadline (furthest out first)" },
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
] as const;
export type TaskSort = (typeof TASK_SORTS)[number]["key"];

export const TASK_GROUPINGS = [
  { key: "project", label: "Project" },
  { key: "person", label: "Person" },
  { key: "none", label: "No grouping" },
] as const;
export type TaskGrouping = (typeof TASK_GROUPINGS)[number]["key"];

const NONE_LAST = Number.MAX_SAFE_INTEGER;
const byName = (a: Task, b: Task) => a.name.localeCompare(b.name);
const deadlineOf = (task: Task) => task.deadline?.slice(0, 10) ?? null;

/** Soonest or furthest out first; tasks with no deadline always last. */
function byDeadline(direction: 1 | -1) {
  return (a: Task, b: Task) => {
    const [first, second] = [deadlineOf(a), deadlineOf(b)];
    if (first === second) return 0;
    if (first === null) return 1;
    if (second === null) return -1;
    return direction * first.localeCompare(second);
  };
}

const byCreated = (direction: 1 | -1) => (a: Task, b: Task) => direction * (a.createdAt ?? "").localeCompare(b.createdAt ?? "");

/**
 * Sorts for List and Kanban. Priority keeps each Priority Ladder level
 * together and runs P1 to P10 inside it, then soonest deadline.
 */
export function sortTasks(tasks: Task[], sort: TaskSort, directory: TaskDirectory): Task[] {
  const soonest = byDeadline(1);
  const compare: Record<TaskSort, (a: Task, b: Task) => number> = {
    priority: (a, b) => directory.ladderPosition(a) - directory.ladderPosition(b) || (a.importance ?? NONE_LAST) - (b.importance ?? NONE_LAST) || soonest(a, b),
    soonest,
    furthest: byDeadline(-1),
    newest: byCreated(-1),
    oldest: byCreated(1),
  };
  return [...tasks].sort((a, b) => compare[sort](a, b) || byName(a, b));
}

export interface TaskGroup {
  key: string;
  name: string;
  tasks: Task[];
}

export const NOT_FILED = "Not filed yet";
export const NOBODY = "Nobody yet";

/** Who the task is with: the assignee's name, "Nobody yet" on a shared task no one has, or null on a personal one. */
function personOf(task: Task, directory: TaskDirectory): string | null {
  const name = directory.assigneeName(task);
  return name === "Unassigned" ? NOBODY : name;
}

/**
 * Groups already-sorted tasks by project or person, by name, with "Not
 * filed yet" or "Nobody yet" last. Personal tasks are yours: "You".
 */
export function groupTasks(sorted: Task[], grouping: TaskGrouping, directory: TaskDirectory): TaskGroup[] {
  if (grouping === "none") return sorted.length ? [{ key: "all", name: "All tasks", tasks: sorted }] : [];
  const last = grouping === "project" ? NOT_FILED : NOBODY;
  const nameOf = (task: Task) => (grouping === "project" ? (directory.projectName(task) ?? NOT_FILED) : (personOf(task, directory) ?? "You"));
  const groups = new Map<string, Task[]>();
  for (const task of sorted) groups.set(nameOf(task), [...(groups.get(nameOf(task)) ?? []), task]);
  return [...groups.entries()]
    .map(([name, tasks]) => ({ key: name, name, tasks }))
    .sort((a, b) => Number(a.name === last) - Number(b.name === last) || a.name.localeCompare(b.name));
}

/** Where a task lives, for its row: "MAF · Trust formation · Sam", or "Not filed yet". */
export function taskWhere(task: Task, directory: TaskDirectory): string {
  const person = personOf(task, directory);
  return [directory.filedUnder(task) || NOT_FILED, person !== NOBODY ? person : null].filter(Boolean).join(" · ");
}

/** A row's initial: its person's first letter, "–" for nobody yet, null on a personal task. */
export function personInitial(task: Task, directory: TaskDirectory): string | null {
  const person = personOf(task, directory);
  if (person === null) return null;
  return person === NOBODY ? "–" : person.charAt(0).toUpperCase();
}

export interface DeadlineChip {
  label: string;
  /** Red when overdue, yellow for today, plain otherwise (and with none). */
  tone: "overdue" | "today" | "plain";
}

/** The chip every row shows: its deadline, or "No deadline". A done task shows when it was finished. */
export function deadlineChip(task: Task, today: string = localToday()): DeadlineChip {
  if (task.completed) return { label: task.updatedAt ? `Done ${dueLabel(task.updatedAt, today, true).label.replace(/^Due /, "")}` : "Done", tone: "plain" };
  if (!task.deadline) return { label: "No deadline", tone: "plain" };
  const date = task.deadline.slice(0, 10);
  return { label: dueLabel(date, today).label, tone: date < today ? "overdue" : date === today ? "today" : "plain" };
}

/** Kanban's Done column shows what was finished in the last two weeks; the rest is counted as older. */
export const RECENT_DONE_DAYS = 14;

export function recentlyDone(done: Task[], today: string = localToday()): { recent: Task[]; older: number } {
  const [year, month, day] = today.split("-").map(Number);
  const since = localToday(new Date(year, month - 1, day - RECENT_DONE_DAYS));
  const recent = done.filter((task) => !task.updatedAt || task.updatedAt.slice(0, 10) >= since);
  return { recent, older: done.length - recent.length };
}

import type { ArchivePeriod, Task } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import { type DeskNames, NO_DESKS, deskName } from "./desks";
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
  { key: "desk", label: "Desk" },
  { key: "none", label: "No grouping" },
] as const;
export type TaskGrouping = (typeof TASK_GROUPINGS)[number]["key"];

/** A Workspace Project's List also groups by sprint, its default (LIST.md, The page, top to bottom). */
export const SPRINT_GROUPING = { key: "sprint", label: "Sprint" } as const;
/** A Workspace Project's List also groups by epic (`EPIC_GROUPING`, LIST.md). */
export type ListGrouping = TaskGrouping | typeof SPRINT_GROUPING.key | "epic";
export type ListGroupingOption = { key: ListGrouping; label: string };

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
export const NO_DESK = "No desk";

/** Who the task is with: the assignee's name, "Nobody yet" on a shared task no one has, or null on a personal one. */
function personOf(task: Task, directory: TaskDirectory): string | null {
  const name = directory.assigneeName(task);
  return name === "Unassigned" ? NOBODY : name;
}

/**
 * Groups already-sorted tasks by project, person or desk, by name, with
 * "Not filed yet", "Nobody yet" or "No desk" last. Personal tasks are
 * yours: "You". Desks' names come from the page's desks (DESKS.md).
 */
export function groupTasks(sorted: Task[], grouping: TaskGrouping, directory: TaskDirectory, desks: DeskNames = NO_DESKS): TaskGroup[] {
  if (grouping === "none") return sorted.length ? [{ key: "all", name: "All tasks", tasks: sorted }] : [];
  const last = { project: NOT_FILED, person: NOBODY, desk: NO_DESK }[grouping];
  const nameOf = (task: Task) =>
    grouping === "project" ? (directory.projectName(task) ?? NOT_FILED) : grouping === "desk" ? (deskName(task, desks) ?? NO_DESK) : (personOf(task, directory) ?? "You");
  const groups = new Map<string, Task[]>();
  for (const task of sorted) groups.set(nameOf(task), [...(groups.get(nameOf(task)) ?? []), task]);
  return [...groups.entries()]
    .map(([name, tasks]) => ({ key: name, name, tasks }))
    .sort((a, b) => Number(a.name === last) - Number(b.name === last) || a.name.localeCompare(b.name));
}

/** Where a task lives, for its row: "MAF · Trust formation · Sam" (project, desk, person), or "Not filed yet". */
export function taskWhere(task: Task, directory: TaskDirectory, desks: DeskNames = NO_DESKS): string {
  const person = personOf(task, directory);
  return [directory.filedUnder(task) || NOT_FILED, deskName(task, desks), person !== NOBODY ? person : null].filter(Boolean).join(" · ");
}

export interface DeadlineChip {
  label: string;
  /** Red when overdue, yellow for today, plain otherwise (and with none). */
  tone: "overdue" | "today" | "plain";
}

/** The day a done task was finished, on this device's calendar: by `completedAt`, or `updatedAt` for one finished before that was kept. */
export function finishedOn(task: Task): string | null {
  const at = task.completedAt ?? task.updatedAt;
  return at ? localToday(new Date(at)) : null;
}

/** The chip every row shows: its deadline, or "No deadline". A done task shows when it was finished. */
export function deadlineChip(task: Task, today: string = localToday()): DeadlineChip {
  const finished = task.completed ? finishedOn(task) : null;
  if (task.completed) return { label: finished ? `Done ${dueLabel(finished, today, true).label.replace(/^Due /, "")}` : "Done", tone: "plain" };
  if (!task.deadline) return { label: "No deadline", tone: "plain" };
  const date = task.deadline.slice(0, 10);
  return { label: dueLabel(date, today).label, tone: date < today ? "overdue" : date === today ? "today" : "plain" };
}

/** `today` moved back by days, months or years (`YYYY-MM-DD`). */
function before(today: string, { days = 0, months = 0, years = 0 }): string {
  const [year, month, day] = today.split("-").map(Number);
  return localToday(new Date(year - years, month - 1 - months, day - days));
}

/** Kanban's Done column shows what was finished in the last two weeks; the rest is in the archive. A Workspace Project's shows this sprint instead. */
export const RECENT_DONE_DAYS = 14;

/** The first day of the last two weeks. */
export function recentSince(today: string = localToday()): string {
  return before(today, { days: RECENT_DONE_DAYS });
}

/** Done tasks finished on `since` or later, and how many before. Unknown finish dates count as recent, so nothing vanishes from Done. */
export function recentlyDone(done: Task[], since: string = recentSince(), today: string = localToday()): { recent: Task[]; older: number } {
  const recent = done.filter((task) => (finishedOn(task) ?? today) >= since);
  return { recent, older: done.length - recent.length };
}

export const ARCHIVE_PERIOD_LABELS: Record<ArchivePeriod, string> = {
  "1m": "1 month",
  "3m": "3 months",
  "6m": "6 months",
  "1y": "1 year",
  forever: "Forever",
};

const PERIOD_AGO: Record<Exclude<ArchivePeriod, "forever">, { months?: number; years?: number }> = {
  "1m": { months: 1 },
  "3m": { months: 3 },
  "6m": { months: 6 },
  "1y": { years: 1 },
};

/**
 * The archive: done tasks finished before `since` (the last two weeks, or
 * this sprint on a Workspace Project), so each is in Done or here, most
 * recently finished first. Those finished longer ago than the person's
 * period are past it: still restorable until everyone on them is past
 * theirs. Nothing is deleted on its own; people delete by hand.
 */
export function archiveOf(done: Task[], keeps: ArchivePeriod, today: string = localToday(), since: string = recentSince(today)): { kept: Task[]; past: Task[] } {
  const cutoff = keeps === "forever" ? null : before(today, PERIOD_AGO[keeps]);
  const older = done
    .filter((task) => (finishedOn(task) ?? today) < since)
    .sort((a, b) => (finishedOn(b) as string).localeCompare(finishedOn(a) as string) || a.name.localeCompare(b.name));
  return {
    kept: older.filter((task) => cutoff === null || (finishedOn(task) as string) >= cutoff),
    past: older.filter((task) => cutoff !== null && (finishedOn(task) as string) < cutoff),
  };
}

/**
 * Keeps rows where they were while someone works through a list task by
 * task: the tasks in `held` order (ids from when they started), then any
 * that have appeared since, as `sorted` has them. Tasks no longer shown
 * drop out. With nothing held, `sorted` as it is.
 */
export function heldOrder(sorted: Task[], held: readonly string[] | null): Task[] {
  if (!held) return sorted;
  const byId = new Map(sorted.map((task) => [task.id, task]));
  const kept = held.flatMap((id) => byId.get(id) ?? []);
  const keptIds = new Set(kept.map((task) => task.id));
  return [...kept, ...sorted.filter((task) => !keptIds.has(task.id))];
}

import type { TaskStatus } from "life-dashboard-shared-types";
import { addDays } from "./dashboard";
import { type Sprint, currentSprint, isSprintStart, quarterAt, quarterOf, sprintPeriodOn } from "./sprints";

/**
 * Where a Workspace Project's open task is (LIST.md, Where a task is): a
 * sprint, a sprint's open questions or its backlog (each by the sprint's
 * first day), a quarter's backlog (by the quarter's first day), or the
 * Backlog. Stored on the task as one string, so it's only ever in one.
 */
export type PlaceKind = "sprint" | "questions" | "sprint-backlog" | "quarter" | "backlog";

export interface Place {
  kind: PlaceKind;
  /** The sprint's or quarter's first day; null for the Backlog. */
  start: string | null;
}

export const BACKLOG: Place = { kind: "backlog", start: null };

const DATED_KINDS = ["sprint", "questions", "sprint-backlog", "quarter"] as const;
const SPRINT_KINDS: readonly PlaceKind[] = ["sprint", "questions", "sprint-backlog"];

/** "sprint:2027-01-11", "quarter:2026-12-28" or "backlog". */
export function placeKey(place: Place): string {
  return place.start === null ? place.kind : `${place.kind}:${place.start}`;
}

/** A stored place read back, or null when it isn't one. */
export function parsePlace(value: unknown): Place | null {
  if (value === "backlog") return BACKLOG;
  if (typeof value !== "string") return null;
  const match = /^([a-z-]+):(\d{4}-\d{2}-\d{2})$/.exec(value);
  if (!match || !(DATED_KINDS as readonly string[]).includes(match[1])) return null;
  return { kind: match[1] as PlaceKind, start: match[2] };
}

/** Whether a place's day is a real sprint start, or quarter start, on this calendar. */
export function isPlaceOn(anchor: string, place: Place): boolean {
  if (place.start === null) return true;
  if (place.kind === "quarter") return quarterOf(anchor, place.start).start === place.start;
  return isSprintStart(anchor, place.start);
}

/**
 * What places depend on, for one Project: its Workspace's calendar, the
 * person's own day (never the server's, LIST.md), and which of the
 * Project's sprints and quarters have been planned.
 */
export interface PlaceDays {
  anchor: string;
  today: string;
  /** First days of the Project's planned sprints. */
  plannedSprints?: ReadonlySet<string>;
  /** First days of the Project's planned quarters. */
  plannedQuarters?: ReadonlySet<string>;
  /** First days of the Project's sprints planned before they started: what rolls over into one goes into its open questions. */
  plannedEarly?: ReadonlySet<string>;
}

/** The sprint after this one, across a planning week. */
export function sprintAfter(anchor: string, sprint: Pick<Sprint, "end">): Sprint {
  const period = sprintPeriodOn(anchor, addDays(sprint.end, 1));
  return period.kind === "sprint" ? period : quarterAt(anchor, period.quarter.index + 1).sprints[0];
}

const thisSprintOf = (days: PlaceDays) => currentSprint(days.anchor, days.today).sprint;

/**
 * Whether a sprint shows on the List: this one and the next always, later
 * ones only once their quarter is planned (LIST.md, When the quarter has
 * no plan). A task placed in one that doesn't show is in the Backlog.
 */
function sprintShows(days: PlaceDays, start: string): boolean {
  return start <= sprintAfter(days.anchor, thisSprintOf(days)).start || (days.plannedQuarters?.has(quarterOf(days.anchor, start).start) ?? false);
}

/** The fields of a task that decide where it is. */
export interface PlacedTask {
  place?: string | null;
  status: TaskStatus;
  deadline: string | null;
  completed: boolean;
}

/**
 * The sprint a deadline puts a task in: the one it falls in. An overdue
 * one, or one whose sprint is already over, goes in this sprint; one in a
 * planning week goes in the sprint before it, since the work is due by then.
 */
export function sprintForDeadline(days: PlaceDays, deadline: string): Sprint {
  const current = thisSprintOf(days);
  const day = deadline.slice(0, 10);
  const period = sprintPeriodOn(days.anchor, day);
  const sprint = period.kind === "sprint" ? period : quarterAt(days.anchor, period.quarter.index).sprints.at(-1)!;
  return sprint.start < current.start ? current : sprint;
}

/** Where a deadline puts a task: its sprint, or that sprint's open questions once it's planned (LIST.md, Deadlines). */
function placeForDeadline(days: PlaceDays, deadline: string): Place {
  const { start } = sprintForDeadline(days, deadline);
  return { kind: days.plannedSprints?.has(start) ? "questions" : "sprint", start };
}

/** The status a place gives (LIST.md, Moving a task): a sprint keeps In Progress and otherwise means To Do; anywhere else is Backlog, and Unsorted stays Unsorted. */
export function statusIn(place: Place, status: TaskStatus): TaskStatus {
  if (place.kind === "sprint") return status === "In Progress" ? "In Progress" : "To Do";
  return status === "Unsorted" ? "Unsorted" : "Backlog";
}

/**
 * Where a task with no place yet goes, first rule that fits (LIST.md,
 * Existing tasks): In Progress in this sprint; with a deadline, its
 * deadline's sprint; To Do in this sprint; anything else in the Backlog.
 * New tasks, and tasks from before places, start here.
 */
export function firstPlace(task: PlacedTask, days: PlaceDays): Place {
  const thisSprint: Place = { kind: "sprint", start: thisSprintOf(days).start };
  if (task.status === "In Progress") return thisSprint;
  if (task.deadline) return placeForDeadline(days, task.deadline);
  return task.status === "To Do" ? thisSprint : BACKLOG;
}

/**
 * Where an open task is today (LIST.md): its stored place, with time
 * applied when it's read, so no job has to run. A sprint that has ended
 * hands its unfinished tasks, and its backlog's, to this sprint's backlog,
 * or its open questions when they're due in this sprint or it was planned
 * early. A sprint or quarter that doesn't show yet is the Backlog.
 */
export function placeNow(task: PlacedTask, days: PlaceDays): Place {
  const stored = parsePlace(task.place) ?? firstPlace(task, days);
  if (stored.start === null) return stored;
  const current = thisSprintOf(days);
  if (stored.kind === "quarter") {
    const quarter = quarterAt(days.anchor, quarterOf(days.anchor, stored.start).index);
    return quarter.end >= days.today && days.plannedQuarters?.has(stored.start) ? stored : BACKLOG;
  }
  if (stored.start < current.start) {
    const dueNow = task.deadline !== null && task.deadline.slice(0, 10) >= current.start && task.deadline.slice(0, 10) <= current.end;
    // A sprint planned early was planned before this rolled over, so the team hasn't agreed to it (SPRINT-PLANNING.md, Starting).
    return { kind: dueNow || (days.plannedEarly?.has(current.start) ?? false) ? "questions" : "sprint-backlog", start: current.start };
  }
  return sprintShows(days, stored.start) ? stored : BACKLOG;
}

/** The sprint an open task rolled over from (its first day), until someone picks or moves it; null otherwise. */
export function rolledOverFrom(task: PlacedTask, days: PlaceDays): string | null {
  const stored = parsePlace(task.place);
  if (task.completed || !stored || stored.start === null || !SPRINT_KINDS.includes(stored.kind)) return null;
  return stored.start < thisSprintOf(days).start ? stored.start : null;
}

/** A task as it reads today: its place and the status that place gives. A done task keeps its own. */
export function readTask<T extends PlacedTask>(task: T, days: PlaceDays): T & { place: string; rolledOverFrom: string | null } {
  const place = placeNow(task, days);
  return { ...task, place: placeKey(place), status: task.completed ? task.status : statusIn(place, task.status), rolledOverFrom: rolledOverFrom(task, days) };
}

/** What a save changes that can move a task. */
export interface PlaceChange {
  status?: TaskStatus;
  deadline?: string | null;
  completed?: boolean;
  /** A place chosen for it, such as answering an open question: one the List shows today. */
  place?: string;
}

/**
 * Whether a task can be put in this place today: one the List shows, in no
 * sprint or quarter that's over. An ended sprint itself is allowed too, as
 * Undo puts a rolled-over task back there (`rolledOverPlace`): it reads as
 * rolled over again.
 */
export function placeShows(place: Place, days: PlaceDays): boolean {
  if (!isPlaceOn(days.anchor, place)) return false;
  if (place.start === null) return true;
  if (place.kind === "quarter") return placeNow({ place: placeKey(place), status: "Backlog", deadline: null, completed: false }, days).kind === "quarter";
  const current = thisSprintOf(days).start;
  if (place.start < current) return place.kind === "sprint";
  return sprintShows(days, place.start);
}

/** Where a task was before it rolled over, to put it back there (Undo): its ended sprint. Null for one that didn't roll over. */
export function rolledOverPlace(task: { rolledOverFrom?: string | null }): string | null {
  return task.rolledOverFrom ? placeKey({ kind: "sprint", start: task.rolledOverFrom }) : null;
}

/** Where a new task goes, or one from before places, and the status that gives it (LIST.md, Existing tasks). */
export function placeForNew(task: PlacedTask, days: PlaceDays): { place: string; status: TaskStatus } {
  const place = placeKey(firstPlace(task, days));
  return { place, status: task.completed ? task.status : statusIn(placeNow({ ...task, place }, days), task.status) };
}

/**
 * Where a save leaves a task, and its status, or null when it doesn't
 * move it (LIST.md, Moving a task and Deadlines). A new deadline goes
 * first: it puts the task in its sprint, except one In Progress (it stays
 * in this sprint) or one already in that sprint. Then a status changed
 * anywhere: In Progress puts the task in this sprint; To Do too, unless
 * it's already in a later one; Backlog moves it to its sprint's backlog.
 * Marking it done leaves it where it is. A chosen place wins, and its
 * status follows it. `task` is as stored.
 */
export function placeAfter(task: PlacedTask, change: PlaceChange, days: PlaceDays): { place: string; status: TaskStatus } | null {
  const chosen = parsePlace(change.place);
  if (chosen) {
    // The status the place gives as it reads today: an ended sprint's is its rolled-over place's.
    const reads = placeNow({ ...task, completed: false, place: placeKey(chosen) }, days);
    return { place: placeKey(chosen), status: statusIn(reads, change.status ?? statusIn(placeNow(task, days), task.status)) };
  }
  if (change.completed === true || change.status === "Done") return null;
  const reopening = task.completed && (change.completed === false || change.status !== undefined);
  const deadlineMoves = Boolean(change.deadline) && change.deadline !== task.deadline;
  let place = placeNow(task, days);
  let status = statusIn(place, task.status);
  if (deadlineMoves && change.status !== "In Progress" && status !== "In Progress") {
    const target = sprintForDeadline(days, change.deadline as string);
    const alreadyThere = (place.kind === "sprint" || place.kind === "questions") && place.start === target.start;
    if (!alreadyThere) place = placeForDeadline(days, change.deadline as string);
    status = statusIn(place, status);
  }
  const statusChanged = change.status !== undefined && (reopening || change.status !== status);
  if (!deadlineMoves && !statusChanged && !reopening) return null;
  if (statusChanged) place = placeForStatus(place, change.status as TaskStatus, thisSprintOf(days));
  if (change.status !== undefined) status = change.status;
  const deadline = change.deadline !== undefined ? change.deadline : task.deadline;
  const shown = placeNow({ ...task, deadline, completed: false, place: placeKey(place) }, days);
  return { place: placeKey(place), status: statusIn(shown, status) };
}

/** Where a status changed somewhere else puts a task (LIST.md, Moving a task). */
function placeForStatus(place: Place, status: TaskStatus, current: Sprint): Place {
  const inSprintOf = place.kind === "sprint" || place.kind === "questions" ? place.start : null;
  if (status === "In Progress") return { kind: "sprint", start: current.start };
  if (status === "To Do") {
    if (inSprintOf !== null && inSprintOf > current.start) return { kind: "sprint", start: inSprintOf };
    return { kind: "sprint", start: current.start };
  }
  return inSprintOf !== null ? { kind: "sprint-backlog", start: inSprintOf } : place;
}

/** A sprint's open tasks (LIST.md): in the sprint itself, not its open questions or backlog. Tasks as the API serves them. */
export function inSprint<T extends { place?: string | null; completed: boolean }>(tasks: T[], sprint: Pick<Sprint, "start">): T[] {
  const key = placeKey({ kind: "sprint", start: sprint.start });
  return tasks.filter((task) => !task.completed && task.place === key);
}

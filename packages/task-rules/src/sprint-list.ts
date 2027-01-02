import type { PlaceOrders, ProjectMember, Task, TaskInput } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import { addDays, rangeLabel, shortDate } from "./dashboard";
import { inSharedOrder } from "./epics";
import { isLead, personLabel } from "./people";
import { type PlaceDays, parsePlace, placeKey, sprintAfter } from "./places";
import { type PlanningWeek, type Quarter, type Sprint, SPRINT_LENGTH_DAYS, currentSprint, quarterOf } from "./sprints";
import { finishedOn, recentSince } from "./task-views";

/**
 * A Workspace Project's List grouped by sprint (LIST.md, The page, top
 * to bottom): this sprint with its open questions and backlog, then the
 * coming sprints (the quarter's, once it's planned, else just the next
 * one), the Backlog, and what was done this sprint. Tasks are as the API
 * serves them, each in the place it's in today.
 */

export interface SprintSection<T> {
  sprint: Sprint;
  /** Whether the Project's team has planned it: its open questions then go at the bottom. */
  planned: boolean;
  tasks: T[];
  questions: T[];
  backlog: T[];
}

export interface SprintLayout<T> {
  thisSprint: SprintSection<T>;
  /** The quarter the coming sprints are in, once it's planned; null shows the next sprint alone, with no quarter heading. */
  quarter: (Pick<Quarter, "index" | "label" | "start"> & { current: boolean }) | null;
  coming: SprintSection<T>[];
  /** The planned quarter's planning week, marked after its last sprint. */
  planning: PlanningWeek | null;
  /** The planned quarter's backlog: planned for it, with no sprint yet. */
  quarterBacklog: T[] | null;
  /** Open tasks in no quarter and no sprint. */
  backlog: T[];
  /** Done this sprint, newest first. */
  done: T[];
}

/** A place's open tasks in the team's shared order (LIST.md, Order). */
export function inPlaceOrder<T extends Task>(tasks: T[], place: string, order: readonly string[] | undefined): T[] {
  return inSharedOrder(
    tasks.filter((task) => !task.completed && (task.place ?? "backlog") === place),
    order,
  );
}

/** The List's sections, each place in the team's shared order; open questions oldest first. */
export function sprintLayout<T extends Task>(tasks: T[], days: PlaceDays, orders: PlaceOrders = {}): SprintLayout<T> {
  const inPlace = (key: string, order = orders[key]) => inPlaceOrder(tasks, key, order);
  const section = (sprint: Sprint): SprintSection<T> => ({
    sprint,
    planned: days.plannedSprints?.has(sprint.start) ?? false,
    tasks: inPlace(placeKey({ kind: "sprint", start: sprint.start })),
    questions: inPlace(placeKey({ kind: "questions", start: sprint.start }), []),
    backlog: inPlace(placeKey({ kind: "sprint-backlog", start: sprint.start })),
  });

  const thisSprint = currentSprint(days.anchor, days.today).sprint;
  const next = sprintAfter(days.anchor, thisSprint);
  const quarter = quarterOf(days.anchor, next.start);
  const planned = days.plannedQuarters?.has(quarter.start) ?? false;
  return {
    thisSprint: section(thisSprint),
    quarter: planned ? { index: quarter.index, label: quarter.label, start: quarter.start, current: quarter.index === quarterOf(days.anchor, days.today).index } : null,
    coming: (planned ? quarter.sprints.filter((sprint) => sprint.start >= next.start) : [next]).map(section),
    planning: planned ? quarter.planning : null,
    quarterBacklog: planned ? inPlace(placeKey({ kind: "quarter", start: quarter.start })) : null,
    backlog: inPlace("backlog"),
    done: doneBetween(tasks, thisSprint.start, thisSprint.end),
  };
}

/** The same sections with only the tasks kept, as for one person or a search; the sprints stay. */
export function narrowLayout<T>(layout: SprintLayout<T>, keep: (task: T) => boolean): SprintLayout<T> {
  const section = (each: SprintSection<T>): SprintSection<T> => ({ ...each, tasks: each.tasks.filter(keep), questions: each.questions.filter(keep), backlog: each.backlog.filter(keep) });
  return {
    ...layout,
    thisSprint: section(layout.thisSprint),
    coming: layout.coming.map(section),
    quarterBacklog: layout.quarterBacklog?.filter(keep) ?? null,
    backlog: layout.backlog.filter(keep),
    done: layout.done.filter(keep),
  };
}

/**
 * A Workspace Project's open Unsorted tasks, wherever they are, in the
 * List's order: Kanban's Unsorted column shows them all (LIST.md, Kanban).
 */
export function openUnsorted<T extends Task>(layout: SprintLayout<T>): T[] {
  const sections = [layout.thisSprint, ...layout.coming];
  const all = [...sections.flatMap((each) => [...each.tasks, ...each.questions, ...each.backlog]), ...(layout.quarterBacklog ?? []), ...layout.backlog];
  return all.filter((task) => task.status === "Unsorted");
}

/** This sprint without its Unsorted tasks, for under Kanban's columns, where the Unsorted column already shows them. */
export function withoutUnsorted<T extends Task>(section: SprintSection<T>): SprintSection<T> {
  const sorted = (task: T) => task.status !== "Unsorted";
  return { ...section, tasks: section.tasks.filter(sorted), questions: section.questions.filter(sorted), backlog: section.backlog.filter(sorted) };
}

/** Tasks finished from `from` to `to`, on this device's days, newest first (LIST.md, Done this sprint). */
export function doneBetween<T extends Task>(tasks: T[], from: string, to: string): T[] {
  const finishedAt = (task: Task) => task.completedAt ?? task.updatedAt ?? "";
  return tasks
    .filter((task) => {
      const day = task.completed ? finishedOn(task) : null;
      return day !== null && day >= from && day <= to;
    })
    .sort((a, b) => finishedAt(b).localeCompare(finishedAt(a)));
}

/** What Areas, Home and Projects outside a Workspace show at the bottom of the List: the last 14 days' done tasks (LIST.md, Places with no fixed sprint). */
export function doneLately<T extends Task>(tasks: T[], today: string = localToday()): T[] {
  return doneBetween(tasks, recentSince(today), today);
}

/** How many a done section shows before Show all. */
export const DONE_SHOWN = 5;

/** "3 open · 2 done", in a sprint's heading. */
export function sprintCounts(open: number, done: number): string {
  return `${open} open · ${done} done`;
}

/** "Rolled over from Dec 28 to Jan 10", for a task that came from an ended sprint; null otherwise. */
export function rolledOverLabel(task: Pick<Task, "rolledOverFrom">): string | null {
  const from = task.rolledOverFrom;
  return from ? `Rolled over from ${rangeLabel(from, addDays(from, SPRINT_LENGTH_DAYS - 1))}` : null;
}

/** Why a task is in a sprint's open questions (LIST.md): it rolled over due in this sprint, or its deadline came after planning. */
export function questionReason(task: Pick<Task, "deadline" | "rolledOverFrom">): string {
  const due = task.deadline ? `Due ${shortDate(task.deadline)}.` : "";
  const rolled = rolledOverLabel(task);
  return rolled ? `${rolled}. ${due}`.trim() : `${due} The deadline came after planning.`.trim();
}

/** Answering an open question (LIST.md): into the sprint itself, or its backlog. Null for a task not in one. */
export function answerQuestion(task: Pick<Task, "place">, into: "sprint" | "sprint-backlog"): TaskInput | null {
  const place = parsePlace(task.place);
  return place?.kind === "questions" ? { place: placeKey({ kind: into, start: place.start }) } : null;
}

// The people switch (LIST.md, People switch): Everyone, each person on the Project, and tasks with no Lead.
export const EVERYONE = "";
export const NO_ONE_YET = "none";

export interface PersonChoice {
  id: string;
  label: string;
}

/** Everyone, then each person on the Project by name (not those given no access to it), then "No one yet". */
export function personChoices(people: ProjectMember[]): PersonChoice[] {
  const named = people
    .filter((person) => person.role !== "none")
    .map((person) => ({ id: person.userId, label: personLabel(person) })).sort((a, b) => a.label.localeCompare(b.label));
  return [{ id: EVERYONE, label: "Everyone" }, ...named, { id: NO_ONE_YET, label: "No one yet" }];
}

/** Whether a task is in the chosen person's view: theirs by Lead, or with no Lead for "No one yet". */
export function ledByChoice(task: Pick<Task, "assignedToUserId">, choice: string): boolean {
  if (choice === EVERYONE) return true;
  if (choice === NO_ONE_YET) return !task.assignedToUserId;
  return isLead(task, choice);
}

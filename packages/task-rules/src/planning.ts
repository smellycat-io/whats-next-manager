import type { Task } from "life-dashboard-shared-types";
import { addDays } from "./dashboard";
import type { MoveChoice } from "./moves";
import { type PlaceDays, placeKey, sprintAfter } from "./places";
import type { SprintLayout, SprintSection } from "./sprint-list";
import { type Sprint, currentSprint } from "./sprints";
import { WORDS } from "./words";

/**
 * Planning a Project's sprint (SPRINT-PLANNING.md): which sprints can be
 * planned, what Roll over and Pick tasks list, and the Reviewed mark. The
 * quarter has no plan yet, so the Backlog stands in for its backlog.
 */

/** The last week of a sprint, when the next one can be planned early. */
const EARLY_DAYS = 7;

/** The sprints a team can plan today, first day each: this one until it's planned, and the next during this one's last week. */
export function plannableSprints(days: PlaceDays): string[] {
  const current = currentSprint(days.anchor, days.today).sprint;
  const next = sprintAfter(days.anchor, current);
  const planned = (start: string) => days.plannedSprints?.has(start) ?? false;
  const early = days.today >= addDays(current.end, -(EARLY_DAYS - 1));
  return [...(planned(current.start) ? [] : [current.start]), ...(early && !planned(next.start) ? [next.start] : [])];
}

/** Whether a sprint is being planned before it starts: what's unfinished then goes into its open questions (SPRINT-PLANNING.md, Starting). */
export function plannedEarly(plannedOn: string | null, start: string): boolean {
  return plannedOn !== null && plannedOn < start;
}

/**
 * The day planning finished, on the calendar of whoever finished it
 * (`plannedOn`). A sprint planned before that was kept falls back to the
 * UTC day of `plannedAt`.
 */
export function planningDay({ plannedOn, plannedAt }: { plannedOn?: string | null; plannedAt?: string | null }): string | null {
  return plannedOn ?? plannedAt?.slice(0, 10) ?? null;
}

/** The section of the List a sprint is, among this one and the coming ones. */
export function sectionOf<T>(layout: SprintLayout<T>, start: string): SprintSection<T> | null {
  return [layout.thisSprint, ...layout.coming].find((section) => section.sprint.start === start) ?? null;
}

/**
 * What Roll over lists (SPRINT-PLANNING.md, The steps): the tasks that
 * rolled over into the sprint, in its open questions and its backlog.
 * Planning the next sprint early, it's this sprint's open tasks instead,
 * for information only.
 */
export function rollOverTasks<T extends Task>(layout: SprintLayout<T>, start: string): { tasks: T[]; forInformation: boolean } {
  const section = sectionOf(layout, start);
  if (!section) return { tasks: [], forInformation: false };
  if (start !== layout.thisSprint.sprint.start) return { tasks: layout.thisSprint.tasks, forInformation: true };
  return { tasks: [...section.questions, ...section.backlog.filter((task) => task.rolledOverFrom)], forInformation: false };
}

/** Where Roll over sends a task: this sprint, its backlog, or the quarter's backlog, which is the Backlog while the quarter has no plan. */
export function rollOverChoices(layout: Pick<SprintLayout<unknown>, "quarter">, start: string): MoveChoice[] {
  return [
    { place: placeKey({ kind: "sprint", start }), label: "This sprint" },
    { place: placeKey({ kind: "sprint-backlog", start }), label: WORDS.sprintBacklog },
    layout.quarter ? { place: placeKey({ kind: "quarter", start: layout.quarter.start }), label: WORDS.quarterBacklog(layout.quarter) } : { place: "backlog", label: "Backlog" },
  ];
}

/** A task past its deadline gets a new one as it goes in the sprint: the sprint's last day. Undefined keeps the one it has. */
export function deadlineIntoSprint(task: Pick<Task, "deadline">, sprint: Pick<Sprint, "start" | "end">): string | undefined {
  return task.deadline && task.deadline.slice(0, 10) < sprint.start ? sprint.end : undefined;
}

/** What Pick tasks picks from: the sprint's backlog, then the quarter's backlog, or the Backlog while the quarter has no plan. */
export function pickFrom<T>(layout: SprintLayout<T>, start: string): { sprintBacklog: T[]; later: T[]; laterLabel: string } {
  const section = sectionOf(layout, start);
  return {
    sprintBacklog: section?.backlog ?? [],
    later: layout.quarterBacklog ?? layout.backlog,
    laterLabel: layout.quarter ? WORDS.quarterBacklog(layout.quarter) : "Backlog",
  };
}

/** Whether the team has gone through a task for this sprint's planning. The mark starts over each sprint. */
export function isReviewed(task: Pick<Task, "reviewedFor">, start: string): boolean {
  return task.reviewedFor === start;
}

/** "3 of 7 reviewed". */
export function reviewedCount(tasks: Pick<Task, "reviewedFor">[], start: string): string {
  return `${tasks.filter((task) => isReviewed(task, start)).length} of ${tasks.length} reviewed`;
}

/** Pick tasks' Take out (SPRINT-PLANNING.md): into the sprint's own backlog, the deadline kept as it is. */
export function takeOutOf(start: string): { place: string; answer: "keep" } {
  return { place: placeKey({ kind: "sprint-backlog", start }), answer: "keep" };
}

import { addDays } from "./dashboard";

/**
 * A Workspace's sprint calendar (SPRINTS.md): fixed two-week sprints from
 * a Monday, the anchor, six to a quarter, then a planning week, 13 weeks
 * in all. Every Project in the Workspace runs on it. Dates are
 * `YYYY-MM-DD`, read as calendar days, so time zones and clock changes
 * never move a sprint.
 */

export const SPRINT_LENGTH_DAYS = 14;
export const SPRINTS_PER_QUARTER = 6;
export const PLANNING_WEEK_DAYS = 7;
export const QUARTER_DAYS = SPRINT_LENGTH_DAYS * SPRINTS_PER_QUARTER + PLANNING_WEEK_DAYS;

/** The anchor of a Workspace that hasn't stored its own: Monday, December 28, 2026, so every Workspace shares PMI's calendar until it sets one. */
export const DEFAULT_SPRINT_ANCHOR = "2026-12-28";

/** Which quarter, counted from the anchor (0 is the first; before it is negative), and its name: "Q1 2027". */
export interface QuarterName {
  index: number;
  label: string;
}

export interface Sprint {
  kind: "sprint";
  /** Its first day, a Monday, which is also its planning day. */
  start: string;
  /** Its last day, a Sunday. */
  end: string;
  /** 1 to 6 in its quarter. */
  number: number;
  quarter: QuarterName;
}

export interface PlanningWeek {
  kind: "planning";
  start: string;
  end: string;
  quarter: QuarterName;
}

export type SprintPeriod = Sprint | PlanningWeek;

export interface Quarter extends QuarterName {
  start: string;
  end: string;
  sprints: Sprint[];
  /** The week after its sixth sprint, before the next quarter. */
  planning: PlanningWeek;
}

/** A Workspace's anchor: its own, or the shared default. */
export function sprintAnchorOf(workspace: { sprintAnchor?: string | null } | undefined): string {
  return workspace?.sprintAnchor ?? DEFAULT_SPRINT_ANCHOR;
}

function dayNumber(date: string): number {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Whether a date is a Monday, as an anchor must be. */
export function isMonday(date: string): boolean {
  // Day 0 of the Unix epoch, Jan 1 1970, was a Thursday.
  return (((dayNumber(date) + 3) % 7) + 7) % 7 === 0;
}

/** The quarter `index` quarters after the anchor's (before it when negative). */
export function quarterAt(anchor: string, index: number): Quarter {
  const start = addDays(anchor, index * QUARTER_DAYS);
  const end = addDays(start, QUARTER_DAYS - 1);
  // Named Q1 to Q4 counting from the anchor's quarter, in the year it ends.
  const quarter: QuarterName = { index, label: `Q${(((index % 4) + 4) % 4) + 1} ${end.slice(0, 4)}` };
  const sprints = Array.from({ length: SPRINTS_PER_QUARTER }, (_, at): Sprint => {
    const sprintStart = addDays(start, at * SPRINT_LENGTH_DAYS);
    return { kind: "sprint", start: sprintStart, end: addDays(sprintStart, SPRINT_LENGTH_DAYS - 1), number: at + 1, quarter };
  });
  const planningStart = addDays(start, SPRINTS_PER_QUARTER * SPRINT_LENGTH_DAYS);
  return { ...quarter, start, end, sprints, planning: { kind: "planning", start: planningStart, end, quarter } };
}

/** The quarter a day falls in. */
export function quarterOf(anchor: string, day: string): Quarter {
  return quarterAt(anchor, Math.floor((dayNumber(day) - dayNumber(anchor)) / QUARTER_DAYS));
}

/** The sprint, or planning week, a day falls in. */
export function sprintPeriodOn(anchor: string, day: string): SprintPeriod {
  const quarter = quarterOf(anchor, day);
  return quarter.sprints.find((sprint) => day.slice(0, 10) <= sprint.end) ?? quarter.planning;
}

/**
 * The sprint to show as this one: the one today is in, or during a
 * planning week the next quarter's first, with that week.
 */
export function currentSprint(anchor: string, today: string): { sprint: Sprint; planning: PlanningWeek | null } {
  const period = sprintPeriodOn(anchor, today);
  if (period.kind === "sprint") return { sprint: period, planning: null };
  return { sprint: quarterAt(anchor, period.quarter.index + 1).sprints[0], planning: period };
}

/** Whether a date starts one of the calendar's sprints, the only dates a goal can be set for. */
export function isSprintStart(anchor: string, date: string): boolean {
  const period = sprintPeriodOn(anchor, date);
  return period.kind === "sprint" && period.start === date;
}

/** A sprint's 14 days, first to last. */
export function daysOfSprint(sprint: Pick<Sprint, "start">): string[] {
  return Array.from({ length: SPRINT_LENGTH_DAYS }, (_, index) => addDays(sprint.start, index));
}

/** What a sprint without a goal says. */
export const NO_SPRINT_GOAL = "Not picked yet";

/** A sprint's goal, trimmed and on one line, or null for none. */
export function sprintGoalText(goal: unknown): string | null {
  if (typeof goal !== "string") return null;
  const line = goal.replace(/\s+/g, " ").trim();
  return line || null;
}

/** The longest a goal may be. */
export const SPRINT_GOAL_MAX = 200;

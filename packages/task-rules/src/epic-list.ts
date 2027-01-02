import type { Epic, Task } from "life-dashboard-shared-types";
import type { EpicSummary } from "./epics";
import type { TaskGroup } from "./task-views";
import { WORDS, capitalized } from "./words";

/**
 * A Workspace Project's List as epics (LIST.md, The Epics side), and its
 * tasks grouped by epic: the two sides of the Tasks or Epics toggle.
 */

export const EPIC_SORTS = [
  { key: "order", label: "Our order" },
  { key: "waiting", label: "Waiting first" },
  { key: "done", label: "Closest to done" },
] as const;
export type EpicSort = (typeof EPIC_SORTS)[number]["key"];

/** Group by Epic on the Tasks side. */
export const EPIC_GROUPING = { key: "epic", label: capitalized(WORDS.epic) } as const;

export const NOT_IN_AN_EPIC = `Not in ${WORDS.anEpic}`;

/** How far along an epic is, 0 to 1; one with no tasks yet is at 0. */
export function doneShare({ progress }: Pick<EpicSummary, "progress">): number {
  return progress.total === 0 ? 0 : progress.done / progress.total;
}

/** Epics in the chosen order, each with its summary: the team's order, the waiting ones first, or closest to done first. Ties keep the team's order. */
export function sortEpicRows<T extends { summary: EpicSummary }>(rows: T[], sort: EpicSort): T[] {
  if (sort === "order") return rows;
  const rank = (row: T) => (sort === "waiting" ? (row.summary.waiting ? 0 : 1) : -doneShare(row.summary));
  return rows.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index).map(({ row }) => row);
}

/** Open tasks in no epic, for the Epics side's last line. */
export function notInAnEpic<T extends Pick<Task, "epicId" | "completed">>(tasks: T[]): T[] {
  return tasks.filter((task) => !task.completed && !task.epicId);
}

/** Tasks grouped by their epic, in the epics' order, then "Not in an epic". Tasks keep their order inside each. */
export function groupByEpic(sorted: Task[], epics: Pick<Epic, "id" | "name">[]): TaskGroup[] {
  const groups = epics.map((epic) => ({ key: epic.id, name: epic.name, tasks: sorted.filter((task) => task.epicId === epic.id) }));
  const known = new Set(epics.map((epic) => epic.id));
  const rest = sorted.filter((task) => !task.epicId || !known.has(task.epicId));
  return [...groups, { key: "no-epic", name: NOT_IN_AN_EPIC, tasks: rest }].filter((group) => group.tasks.length > 0);
}

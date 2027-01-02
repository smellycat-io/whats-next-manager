import type { Epic, ProjectSprint, Task } from "life-dashboard-shared-types";
import { isWaiting, localToday, waitingLookup } from "./availability";
import { monthDay } from "./date-picker";
import { doneShare } from "./epic-list";
import { type EpicSummary, epicSummary, epicTasks } from "./epics";
import type { TaskDirectory } from "./directory";
import { planningDay } from "./planning";
import { placeKey } from "./places";
import { doneBetween } from "./sprint-list";
import { type Sprint, SPRINT_LENGTH_DAYS, daysOfSprint } from "./sprints";
import { WORDS } from "./words";

/*
 * The Workspace and Project dashboards' sprint cards (BUDGETS.md, Sprint
 * dashboards): the Workspace's fixed sprint, counted as the List counts it,
 * its tasks, and the epics with tasks in it.
 */

/** A Project's sprint as its List counts it: open tasks in the sprint, tasks done in its days, and its open questions, which aren't open. */
export interface SprintTally {
  open: number;
  done: number;
  questions: number;
}

/** Counts a Project's tasks for one sprint (LIST.md, This sprint). */
export function sprintTally(tasks: Task[], sprint: Pick<Sprint, "start" | "end">): SprintTally {
  const openIn = (kind: "sprint" | "questions") => {
    const place = placeKey({ kind, start: sprint.start });
    return tasks.filter((task) => !task.completed && task.place === place).length;
  };
  return { open: openIn("sprint"), done: doneBetween(tasks, sprint.start, sprint.end).length, questions: openIn("questions") };
}

/** "2 open questions", or null with none. */
export function openQuestionsLabel(count: number): string | null {
  if (count === 0) return null;
  return `${count} open ${count === 1 ? "question" : "questions"}`;
}

/** "December 28 to January 10 · day 4 of 14 · the Workspace's sprint"; before it starts, just its dates. */
export function sprintDatesLine(sprint: Pick<Sprint, "start" | "end">, today: string = localToday()): string {
  const dates = `${monthDay(sprint.start)} to ${monthDay(sprint.end)}`;
  const day = daysOfSprint(sprint).indexOf(today) + 1;
  return day > 0 ? `${dates} · day ${day} of ${SPRINT_LENGTH_DAYS} · the Workspace's sprint` : `${dates} · the Workspace's sprint`;
}

/** What This sprint says in a planning week: there's no sprint, and when the next one starts. */
export function noSprintLine(next: Pick<Sprint, "start">): string {
  return `No sprint this week. The next sprint starts ${monthDay(next.start)}.`;
}

/** "Planned by Dana on December 29. The team approved it.", or null before it's planned. */
export function plannedByLine(sprint: ProjectSprint | undefined, nameOf: (userId: string) => string): string | null {
  if (!sprint?.planned) return null;
  const day = planningDay(sprint);
  const by = sprint.plannedBy ? ` by ${nameOf(sprint.plannedBy)}` : "";
  const on = day ? ` on ${monthDay(day)}` : "";
  return `Planned${by}${on}.${sprint.teamApproved ? " The team approved it." : ""}`;
}

/** Rows Tasks this sprint shows before its link to the List: the Next card counts as one. */
export const SPRINT_ROWS = 5;

export interface SprintTaskList {
  /** Your tasks' first that isn't waiting on anything; null on All tasks. */
  next: Task | null;
  rows: Task[];
  /** How many the list has in all, for its link to the List. */
  total: number;
}

/**
 * One of Tasks this sprint's lists, from tasks in the sprint in the page's
 * order (My tasks' on a Workspace, the team's on a Project). Your tasks
 * starts with Next, the first not waiting on anything, then up to four
 * more; All tasks shows five.
 */
export function sprintTaskList(ordered: Task[], withNext: boolean, allTasks: Task[], today: string = localToday()): SprintTaskList {
  const waitingOn = waitingLookup(allTasks, today);
  const next = withNext ? (ordered.find((task) => !isWaiting(waitingOn(task))) ?? null) : null;
  const rows = ordered.filter((task) => task !== next).slice(0, SPRINT_ROWS - (next ? 1 : 0));
  return { next, rows, total: ordered.length };
}

/** The groups Epics in this sprint shows, in the order shown. */
export const SPRINT_EPIC_GROUPS = [
  { key: "closest", label: "Closest to done" },
  { key: "moving", label: "Moving" },
  { key: "waiting", label: "Waiting" },
  { key: "done", label: "All tasks done" },
] as const;

export type SprintEpicGroupKey = (typeof SPRINT_EPIC_GROUPS)[number]["key"];

export interface SprintEpic {
  epic: Epic;
  summary: EpicSummary;
  /** Its tasks in this sprint on the page, as the List counts them: open ones in the sprint, and ones done in its days. */
  inSprint: number;
}

export interface SprintEpics {
  groups: { key: SprintEpicGroupKey; label: string; epics: SprintEpic[] }[];
  /** The page's epics closed during the sprint. */
  closed: SprintEpic[];
  /** The page's other open epics, with nothing in this sprint. */
  others: SprintEpic[];
}

/** Which group an epic is in: the first that fits of All tasks done, Waiting, Closest to done and Moving. */
function groupOf(row: SprintEpic, closest: SprintEpic | undefined): SprintEpicGroupKey {
  if (row.summary.canClose) return "done";
  if (row.summary.waiting) return "waiting";
  return row === closest ? "closest" : "moving";
}

/**
 * Epics in this sprint: the open epics with a task of the page's in the
 * sprint (open there, or done in its days), each once, grouped (Closest to done is one epic, the furthest
 * along of those neither done nor waiting). `ownHere` says which epics are
 * the page's own, for those closed during the sprint and the others.
 */
export function sprintEpics(
  epics: Epic[],
  ownHere: (epic: Epic) => boolean,
  pageTasks: Task[],
  allTasks: Task[],
  sprint: Pick<Sprint, "start" | "end">,
  directory: TaskDirectory,
  today: string = localToday(),
): SprintEpics {
  const place = placeKey({ kind: "sprint", start: sprint.start });
  const inSprint = new Set([...pageTasks.filter((task) => !task.completed && task.place === place), ...doneBetween(pageTasks, sprint.start, sprint.end)].map((task) => task.id));
  const rowOf = (epic: Epic): SprintEpic => {
    const tasks = epicTasks(epic, allTasks);
    return { epic, summary: epicSummary(epic, tasks, allTasks, directory, today), inSprint: tasks.filter((task) => inSprint.has(task.id)).length };
  };
  const open = epics.filter((epic) => epic.status === "Open").map(rowOf);
  const shown = open.filter((row) => row.inSprint > 0);
  const closest = shown
    .filter((row) => !row.summary.canClose && !row.summary.waiting && row.summary.progress.done > 0)
    .reduce<SprintEpic | undefined>((best, row) => (!best || doneShare(row.summary) > doneShare(best.summary) ? row : best), undefined);
  const closedOn = (epic: Epic) => (epic.closedAt ? localToday(new Date(epic.closedAt)) : null);
  return {
    groups: SPRINT_EPIC_GROUPS.map(({ key, label }) => ({ key, label, epics: shown.filter((row) => groupOf(row, closest) === key) })).filter((group) => group.epics.length > 0),
    closed: epics
      .filter((epic) => {
        const day = epic.status === "Closed" && ownHere(epic) ? closedOn(epic) : null;
        return day !== null && day >= sprint.start && day <= sprint.end;
      })
      .map(rowOf),
    others: open.filter((row) => row.inSprint === 0 && ownHere(row.epic)),
  };
}

/** "MAF · Owner: You · 2 in this sprint", under an epic's name. */
export function sprintEpicDetail(projectName: string, ownerName: string, inSprint: number): string {
  return [projectName, `Owner: ${ownerName}`, inSprint > 0 ? `${inSprint} in this sprint` : null].filter(Boolean).join(" · ");
}

/** "2 other open epics have nothing in this sprint.", or null with none. */
export function otherEpicsLine(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? `1 other open ${WORDS.epic} has nothing in this sprint.` : `${count} other open ${WORDS.epics} have nothing in this sprint.`;
}

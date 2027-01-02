import type { ProjectMember, Task, TaskStatus } from "life-dashboard-shared-types";
import { shortDate } from "./dashboard";
import { inSharedOrder } from "./epics";
import { personLabel, taskPeopleIds } from "./people";
import { type DropTarget, placeTask } from "./ordering";
import { type Place, type PlaceDays, type PlacedTask, placeKey, placeNow } from "./places";
import type { SprintLayout } from "./sprint-list";
import { type Sprint, currentSprint, sprintPeriodOn } from "./sprints";
import { WORDS } from "./words";

/**
 * Moving a Workspace Project's task to another place or spot (LIST.md,
 * Moving a task and Deadlines): where it lands, what the deadline pop-up
 * asks, and what Move offers. The API, web and phone use these.
 */

/** Where a move puts a task, as stored, and what comes with it. */
export interface MoveOutcome {
  place: string;
  /** Set when the move changes it beyond what the place gives: In Progress dropped in a later sprint becomes To Do. */
  status: TaskStatus | null;
  /** A task with no Lead brought into a planned sprint is led by whoever brought it in. */
  leadUserId: string | null;
  /** Whether it takes the spot it was dropped at; open questions go oldest first. */
  takesSpot: boolean;
  /** Brought into a planned sprint from elsewhere: the team hears about it. */
  broughtIn: boolean;
}

const sprintStarting = (anchor: string, start: string) => sprintPeriodOn(anchor, start) as Sprint;

/**
 * Where moving `task` (as stored) to `to` puts it (LIST.md, Moving a task).
 * Brought into a planned sprint, someone else's task becomes one of its
 * open questions; one with no Lead, or the mover's own, goes straight in.
 */
export function moveOutcome(task: PlacedTask & Pick<Task, "assignedToUserId">, to: Place, days: PlaceDays, moverId: string): MoveOutcome {
  const now = placeNow(task, days);
  const alreadyIn = (now.kind === "sprint" || now.kind === "questions") && now.start === to.start;
  const broughtIn = to.kind === "sprint" && !alreadyIn && (days.plannedSprints?.has(to.start as string) ?? false);
  const lead = task.assignedToUserId ?? null;
  const asks = broughtIn && lead !== null && lead !== moverId;
  const place: Place = asks ? { kind: "questions", start: to.start } : to;
  const later = to.kind === "sprint" && (to.start as string) > currentSprint(days.anchor, days.today).sprint.start;
  return {
    place: placeKey(place),
    status: later && task.status === "In Progress" ? "To Do" : null,
    leadUserId: broughtIn && lead === null ? moverId : null,
    takesSpot: !asks,
    broughtIn,
  };
}

/**
 * Where a card dropped on a sprint Kanban column goes (LIST.md, Kanban),
 * saved as one move with its status; null for Done, which only marks it
 * done and keeps no order. To Do and In Progress put it in this sprint,
 * from wherever it was, the sprint's backlog included. Unsorted keeps it
 * where it is, or puts it in its sprint's backlog, since a sprint's own
 * tasks are never Unsorted.
 */
export function cardDrop(task: PlacedTask, status: TaskStatus, days: PlaceDays): { place: string; status: TaskStatus } | null {
  if (status === "Done") return null;
  if (status !== "Unsorted") return { place: placeKey({ kind: "sprint", start: currentSprint(days.anchor, days.today).sprint.start }), status };
  const now = placeNow(task, days);
  const place: Place = now.kind === "sprint" || now.kind === "questions" ? { kind: "sprint-backlog", start: now.start } : now;
  return { place: placeKey(place), status };
}

/** What the deadline pop-up asks about, or null when the move needs no answer. */
export interface DeadlineQuestion {
  deadline: string;
  /** The chosen sprint's last day, offered as the new deadline; null for a place with no sprint, which offers taking it off. */
  sprintEnd: string | null;
}

/**
 * Whether moving a task to `to` asks about its deadline (LIST.md,
 * Deadlines): when the place has no sprint, or its sprint starts after
 * the deadline. Moving earlier, or within the deadline's sprint, never asks.
 */
export function deadlineQuestion(task: Pick<Task, "deadline">, to: Place, days: PlaceDays): DeadlineQuestion | null {
  if (!task.deadline) return null;
  const deadline = task.deadline.slice(0, 10);
  if (to.kind === "backlog" || to.kind === "quarter" || to.start === null) return { deadline, sprintEnd: null };
  const sprint = sprintStarting(days.anchor, to.start);
  return sprint.start > deadline ? { deadline, sprintEnd: sprint.end } : null;
}

/** What the person answered: a new deadline, the old one kept, or no deadline. */
export type DeadlineAnswer = { deadline: string } | "keep" | "off";

/** The deadline a move saves for an answer: undefined keeps the one it has. */
export function deadlineOf(answer: DeadlineAnswer | null): string | null | undefined {
  if (answer === null || answer === "keep") return undefined;
  return answer === "off" ? null : answer.deadline;
}

/** "Due Jan 24 (was Jan 8)", for the log and the people told. */
export function deadlineChangeText(before: string | null, after: string | null): string {
  const was = before ? ` (was ${shortDate(before)})` : "";
  return after ? `Due ${shortDate(after)}${was}` : `No deadline now${was}`;
}

/** A place Move offers. */
export interface MoveChoice {
  place: string;
  label: string;
}

/** Every sprint and backlog the List shows, in its order: what Move offers (LIST.md, Moving a task). */
export function moveChoices(layout: Pick<SprintLayout<unknown>, "thisSprint" | "coming" | "quarter">): MoveChoice[] {
  const sprint = (name: string, start: string): MoveChoice[] => [
    { place: placeKey({ kind: "sprint", start }), label: name },
    { place: placeKey({ kind: "sprint-backlog", start }), label: `${name}: ${WORDS.sprintBacklog}` },
  ];
  return [
    ...sprint("This sprint", layout.thisSprint.sprint.start),
    ...layout.coming.flatMap((section) => sprint(layout.quarter ? `Sprint ${section.sprint.number}` : "Next sprint", section.sprint.start)),
    ...(layout.quarter ? [{ place: placeKey({ kind: "quarter", start: layout.quarter.start }), label: WORDS.quarterBacklog(layout.quarter) }] : []),
    { place: "backlog", label: "Backlog" },
  ];
}

/** Move's Up and Down: next to the task above or below it in its section, or undefined at the edge. */
export function stepTarget(shown: readonly string[], taskId: string, step: "up" | "down"): DropTarget | undefined {
  const index = shown.indexOf(taskId);
  if (index < 0) return undefined;
  if (step === "up") return index > 0 ? { before: shown[index - 1] } : undefined;
  return index < shown.length - 1 ? { after: shown[index + 1] } : undefined;
}

/** Where a task sits among its section's, to put it back there (Undo): after the one above it, or before the one below. */
export function spotOf(shown: readonly string[], taskId: string): DropTarget {
  const index = shown.indexOf(taskId);
  if (index > 0) return { after: shown[index - 1] };
  if (index === 0 && shown.length > 1) return { before: shown[1] };
  return null;
}

/** The spot a task fills in My tasks: its Project and place, for a Workspace Project's open task; null for any other (LIST.md, My tasks). */
function spotKey(task: Pick<Task, "projectId" | "place" | "completed">): string | null {
  return task.projectId && task.place && !task.completed ? `${task.projectId}|${task.place}` : null;
}

/**
 * My tasks in the person's own order, with each Project and place's spots
 * filled in that team's order (LIST.md, My tasks): a team's reorder swaps
 * its tasks here too, and a sprint that rolls over takes its spots along,
 * since a spot goes by where the task is now.
 */
export function withTeamSpots<T extends Task>(mine: T[], teamOrder: (task: T) => readonly string[] | undefined): T[] {
  const groups = new Map<string, number[]>();
  mine.forEach((task, index) => {
    const key = spotKey(task);
    if (key) groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  const filled = [...mine];
  for (const spots of groups.values()) {
    const tasks = spots.map((index) => mine[index]);
    inSharedOrder(tasks, teamOrder(tasks[0])).forEach((task, at) => (filled[spots[at]] = task));
  }
  return filled;
}

/**
 * What a drag in My tasks does to the dragged task's Project List: next
 * to the last task of the same Project and place it passed, or null when
 * it passed none, such as moving only past other Projects' tasks.
 */
export function teamMoveOf(shown: readonly Task[], taskId: string, target: DropTarget): { place: string; target: DropTarget } | null {
  const task = shown.find((each) => each.id === taskId);
  const key = task && spotKey(task);
  if (!task || !key) return null;
  const sameSpots = (ids: readonly string[]) => ids.filter((id) => spotKey(shown.find((each) => each.id === id)!) === key);
  const ids = shown.map((each) => each.id);
  const before = sameSpots(ids);
  const after = sameSpots(placeTask(ids, taskId, target));
  const was = before.indexOf(taskId);
  const now = after.indexOf(taskId);
  if (was === now) return null;
  return { place: task.place as string, target: now < was ? { before: after[now + 1] } : { after: after[now - 1] } };
}

/** Who the deadline pop-up says will hear about a new deadline: the task's Lead and Involved people, not the mover. */
export function toldAboutDeadline(task: Pick<Task, "assignedToUserId" | "involvedUserIds">, people: ProjectMember[], moverId: string | null): string {
  const names = taskPeopleIds(task)
    .filter((id) => id !== moverId)
    .map((id) => people.find((person) => person.userId === id))
    .filter((person): person is ProjectMember => person !== undefined)
    .map(personLabel);
  if (names.length === 0) return "No one else is on this task, so no one is told.";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${list} will hear about a new deadline.`;
}

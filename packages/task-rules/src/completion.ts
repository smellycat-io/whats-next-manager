import type { Task, TaskInput } from "life-dashboard-shared-types";
import { parsePlace, rolledOverPlace } from "./places";
import { WORDS, quoted } from "./words";

/**
 * Marking a task done or changing its place, and taking it back
 * (ARCHITECTURE.md, Done and Undo). Like the manager's Undo, the apps keep
 * what the task had before the change and send it back through the same
 * update; unlike the manager's day-long window (UNDO_MS), the offer is a
 * short message.
 */

/** How long the apps offer Undo after a change. */
export const UNDO_DONE_MS = 8000;

/** Whether these changes mark an open task done, so the apps offer Undo. */
export function marksDone(task: Pick<Task, "completed">, fields: TaskInput): boolean {
  return !task.completed && fields.completed === true;
}

/** The changes that put a task just marked done back as it was: its old status, open again, which clears `completedAt`. */
export function undoDone(before: Pick<Task, "status">): TaskInput {
  return { status: before.status, completed: false };
}

/** A change the apps offer to take back: what it did, the task as it was, and the changes that undo it. */
export type UndoOffer =
  | {
      /** "Done", "Added to the sprint". */
      text: string;
      task: Task;
      /** What to save on the task to take it back, or a step of its own, such as undoing a task turned into an epic. */
      undo: TaskInput | (() => Promise<unknown>);
    }
  /** A change that isn't one task's, such as finishing sprint planning: undone by a step of its own. */
  | { text: string; task: null; undo: () => Promise<unknown> };

const MOVED_TO: Record<string, string> = {
  sprint: "Added to the sprint",
  questions: "Asked to add to the sprint",
  "sprint-backlog": `Moved to ${quoted(WORDS.sprintBacklog)}`,
  // Only the quarter being planned has a backlog: this one, until the planning week.
  quarter: `Moved to ${quoted(WORDS.quarterBacklog({ label: "", current: true }))}`,
  backlog: "Moved to the Backlog",
};

/** What Undo says a move did: "Moved to the Backlog", Moved to "If we can get to it". */
export function movedText(place: string): string {
  return MOVED_TO[parsePlace(place)?.kind ?? ""] ?? "Moved";
}

/**
 * What these changes to `before` can be undone as, or null: marking it
 * done, or moving it to another place (LIST.md, Moving a task). A task
 * that had rolled over goes back to its ended sprint, so it reads as
 * rolled over again, with the same reason. Given `after`, the task as
 * saved, a status change that moved it is undone too: its place, status,
 * and a Lead a planned sprint gave it.
 */
export function undoOfferFor(before: Task, fields: TaskInput, after?: Task): UndoOffer | null {
  if (marksDone(before, fields)) return { text: "Done", task: before, undo: undoDone(before) };
  const place = fields.place ?? after?.place;
  if (!parsePlace(place) || !before.place || place === before.place) return null;
  const undo: TaskInput = { place: rolledOverPlace(before) ?? before.place };
  if (fields.place === undefined) undo.status = before.status;
  if (after && (after.assignedToUserId ?? null) !== (before.assignedToUserId ?? null)) undo.assignedToUserId = before.assignedToUserId ?? null;
  return { text: movedText(place as string), task: before, undo };
}

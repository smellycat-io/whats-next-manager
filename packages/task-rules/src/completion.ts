import type { Task, TaskInput } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import { finishedOn } from "./task-views";

/**
 * Marking a task done, and taking it back (ARCHITECTURE.md, Done and
 * Undo). Like the manager's Undo, the apps keep what the task had before
 * the change and send it back through the same update; unlike the
 * manager's day-long window (UNDO_MS), the offer is a short message.
 */

/** How long the apps offer Undo once a task is marked done. */
export const UNDO_DONE_MS = 8000;

/** Whether these changes mark an open task done, so the apps offer Undo. */
export function marksDone(task: Pick<Task, "completed">, fields: TaskInput): boolean {
  return !task.completed && fields.completed === true;
}

/** The changes that put a task just marked done back as it was: its old status, open again, which clears `completedAt`. */
export function undoDone(before: Pick<Task, "status">): TaskInput {
  return { status: before.status, completed: false };
}

/**
 * The tasks finished today, on this device's own calendar, most recent
 * first: the Done today view. Only `completedAt` counts, so a task done
 * long ago and only edited today stays out.
 */
export function doneToday(tasks: Task[], now: Date = new Date()): Task[] {
  const today = localToday(now);
  return tasks
    .filter((task) => task.completed && task.completedAt !== null && finishedOn(task) === today)
    .sort((a, b) => (b.completedAt as string).localeCompare(a.completedAt as string));
}

import type { Task } from "life-dashboard-shared-types";

/** What a task waits on before it can start; nothing means it can start now. */
export interface Waiting {
  /** Its start date, while that's still ahead. */
  startsOn: string | null;
  /** Blockers not done yet. A blocker deleted since no longer holds it up. */
  blockers: Task[];
}

/** Today in the user's own time zone, as `YYYY-MM-DD`. */
export function localToday(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

const NOT_WAITING: Waiting = { startsOn: null, blockers: [] };

/** Looks up what each of these tasks waits on, among the same tasks. A done task waits on nothing. */
export function waitingLookup(tasks: Task[], today = localToday()): (task: Task) => Waiting {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return (task) => {
    if (task.completed) return NOT_WAITING;
    return {
      startsOn: task.startDate && task.startDate > today ? task.startDate : null,
      blockers: task.blockedByTaskIds.flatMap((id) => {
        const blocker = byId.get(id);
        return blocker && !blocker.completed ? [blocker] : [];
      }),
    };
  };
}

export function isWaiting(waiting: Waiting): boolean {
  return waiting.startsOn !== null || waiting.blockers.length > 0;
}

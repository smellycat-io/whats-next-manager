import type { Task } from "life-dashboard-shared-types";

/**
 * How often the web app and the phone re-read tasks, so one person's change
 * shows on everyone else's screen without a reload (COLLABORATION.md, Seeing
 * each other's changes). The web also re-reads when its tab comes back into
 * view, and the phone when it comes back to the foreground.
 */
export const TASKS_REFRESH_SECONDS = 15;

/** Each shared Project's tasks after a load, and the Projects whose load failed. */
export interface ProjectLoads {
  tasks: Task[];
  failed: string[];
}

/**
 * Puts together each shared Project's tasks from one load, where some
 * requests may have failed (a busy API): a Project that failed keeps the
 * tasks it showed before, so one failed request never empties the list.
 * `results` are in `projectIds`' order.
 */
export function mergeProjectLoads(projectIds: string[], results: PromiseSettledResult<Task[]>[], previous: Task[]): ProjectLoads {
  const failed: string[] = [];
  const tasks = projectIds.flatMap((projectId, index) => {
    const result = results[index];
    if (result.status === "fulfilled") return result.value;
    failed.push(projectId);
    return previous.filter((task) => task.projectId === projectId);
  });
  return { tasks, failed };
}

/** What to tell the person when some shared Projects' tasks didn't load; they're tried again on the next refresh. */
export function projectLoadError(failed: string[]): string | null {
  if (failed.length === 0) return null;
  return `Couldn't load the tasks of ${failed.length === 1 ? "one shared Project" : `${failed.length} shared Projects`}; trying again in ${TASKS_REFRESH_SECONDS} seconds.`;
}

import { useCallback, useEffect, useState } from "react";
import type { Deadline, DeadlineInput } from "life-dashboard-shared-types";
import type { DeadlineSpace } from "life-dashboard-task-rules";
import { type ApiClient, messageOf } from "life-dashboard-api-client";

const POLL_EVERY_MS = 4_000;
const POLL_FOR_MS = 3 * 60_000;

/** A deadline and the name of the space it's in. */
export type ShownDeadline = Deadline & { spaceName: string };

/**
 * The deadlines of a page's spaces (its own, and for a Workspace or Area
 * those under it), reloaded after each change.
 */
export function useDeadlines(api: ApiClient, spaces: DeadlineSpace[]) {
  const [deadlines, setDeadlines] = useState<ShownDeadline[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = spaces.map(({ kind, id }) => `${kind}:${id}`).join(",");

  const load = useCallback(async () => {
    try {
      const each = await Promise.all(spaces.map(async (space) => (await api.deadlines(space)).map((deadline) => ({ ...deadline, spaceName: space.name }))));
      setDeadlines(each.flat());
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the deadlines: ${messageOf(loadError)}`);
    }
  }, [api, key]);

  useEffect(() => {
    setDeadlines(null);
    void load();
  }, [load]);

  // While the manager checks for matches, look again every few seconds, for a few minutes at most.
  const checking = deadlines?.some((deadline) => deadline.matching !== null) ?? false;
  useEffect(() => {
    if (!checking) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > POLL_FOR_MS) clearInterval(timer);
      else void load();
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [checking, load]);

  async function change(what: string, run: () => Promise<unknown>): Promise<boolean> {
    try {
      await run();
      await load();
      return true;
    } catch (changeError) {
      setError(`Couldn't ${what}: ${messageOf(changeError)}`);
      return false;
    }
  }

  return {
    deadlines,
    error,
    add: (space: DeadlineSpace, fields: DeadlineInput) => change("add the deadline", () => api.addDeadline(space, fields)),
    update: (deadline: Deadline, fields: DeadlineInput) => change("save the deadline", () => api.updateDeadline(deadline.space, deadline.id, fields)),
    remove: (deadline: Deadline) => change("delete the deadline", () => api.deleteDeadline(deadline.space, deadline.id)),
    link: (deadline: Deadline, taskId: string) => change("link the task", () => api.linkToDeadline(deadline.space, deadline.id, taskId)),
    recheck: (deadline: Deadline) => change("re-check matches", () => api.recheckDeadline(deadline.space, deadline.id)),
    unlink: (deadline: Deadline, taskId: string) => change("unlink the task", () => api.unlinkFromDeadline(deadline.space, deadline.id, taskId)),
  };
}

export type DeadlinesState = ReturnType<typeof useDeadlines>;

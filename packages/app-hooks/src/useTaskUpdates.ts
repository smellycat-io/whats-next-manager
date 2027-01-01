import { useCallback, useEffect, useState } from "react";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { type ApiClient, messageOf } from "life-dashboard-api-client";

// Faster than the task list's refresh, since someone watching a task is
// waiting on it.
const ACTIVE_REFRESH_SECONDS = 10;
const ALWAYS_IN_VIEW = () => true;

/**
 * A task's log (progress and comments), re-read while an agent is still on
 * it, and by `reload` after a comment, an Undo or a change of its epic.
 * Pass `sharedProjectId` for a task in a shared Project, and `inView` to
 * skip re-reads while the app is out of sight (the web's hidden tab).
 */
export function useTaskUpdates(api: ApiClient, taskId: string, agentActive: boolean, sharedProjectId?: string, inView: () => boolean = ALWAYS_IN_VIEW) {
  const [updates, setUpdates] = useState<TaskUpdate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  const reload = useCallback(() => setLoads((count) => count + 1), []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const loaded = await api.listTaskUpdates(taskId, sharedProjectId);
        if (!cancelled) {
          setUpdates(loaded);
          setError(null);
        }
      } catch (loadError) {
        if (!cancelled) setError(`Couldn't load progress: ${messageOf(loadError)}`);
      }
    }
    void load();
    const timer = agentActive ? setInterval(() => inView() && void load(), ACTIVE_REFRESH_SECONDS * 1000) : undefined;
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [api, taskId, agentActive, sharedProjectId, inView, loads]);

  return { updates, error, reload };
}

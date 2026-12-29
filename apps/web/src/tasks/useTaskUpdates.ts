import { useCallback, useEffect, useState } from "react";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { pageIsVisible } from "../page-visible";

// Faster than the board's refresh, since someone watching a task is
// waiting on it.
const ACTIVE_REFRESH_SECONDS = 10;

/**
 * A task's log (progress and comments), re-read while an agent is still on
 * it, and by `reload` after a comment. Pass `sharedProjectId` for a task in
 * a shared Project.
 */
export function useTaskUpdates(taskId: string, agentActive: boolean, sharedProjectId?: string) {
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
    const timer = agentActive ? window.setInterval(() => pageIsVisible() && void load(), ACTIVE_REFRESH_SECONDS * 1000) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [taskId, agentActive, sharedProjectId, loads]);

  return { updates, error, reload };
}

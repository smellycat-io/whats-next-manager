import { useEffect, useState } from "react";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

// Faster than the board's refresh, since someone watching a task is
// waiting on it.
const ACTIVE_REFRESH_SECONDS = 10;

/** A task's progress log, re-read while an agent is still on it. */
export function useTaskUpdates(taskId: string, agentActive: boolean) {
  const [updates, setUpdates] = useState<TaskUpdate[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const loaded = await api.listTaskUpdates(taskId);
        if (!cancelled) {
          setUpdates(loaded);
          setError(null);
        }
      } catch (loadError) {
        if (!cancelled) setError(`Couldn't load progress: ${messageOf(loadError)}`);
      }
    }
    void load();
    const timer = agentActive ? window.setInterval(() => void load(), ACTIVE_REFRESH_SECONDS * 1000) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [taskId, agentActive]);

  return { updates, error };
}

import { useCallback, useEffect, useState } from "react";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { messageOf } from "../errors";
import { useServices } from "../services";

// Faster than the list's refresh, since someone watching a task is waiting on it.
const ACTIVE_REFRESH_SECONDS = 10;

/** A task's progress log, re-read while an agent is still on it. Pass `sharedProjectId` for a task in a shared Project. */
export function useTaskUpdates(taskId: string, agentActive: boolean, sharedProjectId?: string) {
  const { api } = useServices();
  const [updates, setUpdates] = useState<TaskUpdate[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Bumped to read it again, after an Undo or a change of the task's epic.
  const [reads, setReads] = useState(0);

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
    const timer = agentActive ? setInterval(() => void load(), ACTIVE_REFRESH_SECONDS * 1000) : undefined;
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [api, taskId, agentActive, sharedProjectId, reads]);

  const reload = useCallback(() => setReads((count) => count + 1), []);
  return { updates, error, reload };
}

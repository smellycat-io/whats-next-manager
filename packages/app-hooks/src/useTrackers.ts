import { useCallback, useEffect, useState } from "react";
import type { DashboardTracker } from "life-dashboard-task-rules";
import type { ApiClient } from "life-dashboard-api-client";

/**
 * The trackers a dashboard reads for its programs and open questions.
 * One that can't be read (no access to its Programs) is left out.
 */
export function useTrackers(api: ApiClient, spaces: Omit<DashboardTracker, "rows">[]) {
  const [trackers, setTrackers] = useState<DashboardTracker[]>([]);
  const key = spaces.map(({ space }) => `${space.kind}/${space.id}`).join(",");

  const load = useCallback(async () => {
    const loaded = await Promise.all(
      spaces.map(async ({ space, name }) => {
        try {
          return { space, name, rows: await api.listTrackerRows(space) };
        } catch {
          return null;
        }
      }),
    );
    setTrackers(loaded.filter((tracker): tracker is DashboardTracker => tracker !== null));
    // `key` names the spaces, so a new array with the same spaces doesn't reload.
  }, [api, key]);

  useEffect(() => {
    void load();
  }, [load]);

  return { trackers, reload: load };
}

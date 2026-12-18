import { useCallback, useEffect, useState } from "react";
import type { DashboardTracker } from "life-dashboard-task-rules";
import { useServices } from "../services";

/**
 * The trackers a dashboard reads for its programs and open questions,
 * as on the web. One that can't be read (no access to its Programs) is
 * left out.
 */
export function useTrackers(spaces: Omit<DashboardTracker, "rows">[]) {
  const { api } = useServices();
  const [trackers, setTrackers] = useState<DashboardTracker[]>([]);
  const key = spaces.map(({ space }) => `${space.kind}/${space.id}`).join(",");

  const load = useCallback(async () => {
    const loaded = await Promise.all(spaces.map(async ({ space, name }) => api.listTrackerRows(space).then((rows) => ({ space, name, rows }), () => null)));
    setTrackers(loaded.filter((tracker): tracker is DashboardTracker => tracker !== null));
    // `key` names the spaces, so a new array with the same spaces doesn't reload.
  }, [api, key]);

  useEffect(() => {
    void load();
  }, [load]);

  return { trackers, reload: load };
}

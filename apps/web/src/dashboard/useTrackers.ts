import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { TrackerRow } from "life-dashboard-shared-types";
import { api } from "../api";

export interface LoadedTracker {
  space: DriveSpace;
  name: string;
  rows: TrackerRow[];
}

/**
 * The trackers a dashboard reads for its programs and open questions.
 * One that can't be read (no access to its Programs) is left out.
 */
export function useTrackers(spaces: { space: DriveSpace; name: string }[]) {
  const [trackers, setTrackers] = useState<LoadedTracker[]>([]);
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
    setTrackers(loaded.filter((tracker): tracker is LoadedTracker => tracker !== null));
    // `key` names the spaces, so a new array with the same spaces doesn't reload.
  }, [key]);

  useEffect(() => {
    void load();
  }, [load]);

  return { trackers, reload: load };
}

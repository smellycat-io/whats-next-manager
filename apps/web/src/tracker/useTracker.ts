import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { TrackerRow, TrackerRowInput } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

/** A space's tracker rows and the changes to them. */
export function useTracker(space: DriveSpace) {
  const { kind, id } = space;
  const [rows, setRows] = useState<TrackerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await api.listTrackerRows({ kind, id }));
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the tracker: ${messageOf(loadError)}`);
    } finally {
      setLoading(false);
    }
  }, [kind, id]);

  useEffect(() => {
    setLoading(true);
    void reload();
  }, [reload]);

  /** Runs a change and reloads, so the order stays the server's; resolves to whether it worked. */
  async function attempt(change: () => Promise<unknown>, failure: string): Promise<boolean> {
    setError(null);
    try {
      await change();
      await reload();
      return true;
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return false;
    }
  }

  return {
    rows,
    loading,
    error,
    add: (row: TrackerRowInput) => attempt(() => api.addTrackerRow(space, row), "Couldn't add the row"),
    update: (rowId: string, fields: TrackerRowInput) => attempt(() => api.updateTrackerRow(space, rowId, fields), "Couldn't save the row"),
    remove: (rowId: string) => attempt(() => api.deleteTrackerRow(space, rowId), "Couldn't delete the row"),
    replaceAll: (all: TrackerRowInput[]) => attempt(() => api.replaceTracker(space, all), "Couldn't import the tracker"),
    reportError: setError,
  };
}

export type TrackerState = ReturnType<typeof useTracker>;

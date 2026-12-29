import { useEffect, useState } from "react";
import type { TrackerRow } from "life-dashboard-shared-types";
import type { DriveSpace } from "life-dashboard-api-client";
import { api } from "../api";

/** A space's tracker rows, every tab; empty without a space, or while they load. */
export function useTrackerRows(space: DriveSpace | null): TrackerRow[] {
  const [rows, setRows] = useState<TrackerRow[]>([]);
  const key = space && `${space.kind}:${space.id}`;
  useEffect(() => {
    let current = true;
    setRows([]);
    if (space) {
      api.listTrackerRows(space).then(
        (loaded) => current && setRows(loaded),
        () => undefined,
      );
    }
    return () => {
      current = false;
    };
  }, [key]);
  return rows;
}

/** A project's programs (its tracker's Programs rows), for filing a task under one; empty without a project. */
export function useProgramsOf(projectId: string | null): TrackerRow[] {
  return useTrackerRows(projectId ? { kind: "project", id: projectId } : null).filter((row) => row.tab === "programs");
}

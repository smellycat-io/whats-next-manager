import { useEffect, useState } from "react";
import type { TrackerRow } from "life-dashboard-shared-types";
import { api } from "../api";

/** A project's programs (its tracker's Programs rows), for filing a task under one; empty without a project. */
export function useProgramsOf(projectId: string | null): TrackerRow[] {
  const [programs, setPrograms] = useState<TrackerRow[]>([]);
  useEffect(() => {
    let current = true;
    setPrograms([]);
    if (projectId) {
      api.listTrackerRows({ kind: "project", id: projectId }).then(
        (rows) => current && setPrograms(rows.filter((row) => row.tab === "programs")),
        () => undefined,
      );
    }
    return () => {
      current = false;
    };
  }, [projectId]);
  return programs;
}

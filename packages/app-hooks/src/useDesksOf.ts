import { createContext, useContext, useEffect, useState } from "react";
import type { Desk } from "life-dashboard-shared-types";
import { type DeskNames, type DeskSpace, NO_DESKS } from "life-dashboard-task-rules";
import type { ApiClient } from "life-dashboard-api-client";

/**
 * The desks of several Workspaces and projects (DESKS.md, List and Kanban),
 * for naming tasks' desks and picking one. A space that won't load (gone, or
 * no longer shared) just has none.
 */
export function useDesksOf(api: ApiClient, spaces: DeskSpace[]): Desk[] {
  const [desks, setDesks] = useState<Desk[]>([]);
  const key = spaces.map((space) => `${space.kind}:${space.id}`).join(",");

  useEffect(() => {
    let current = true;
    setDesks([]);
    void Promise.all(spaces.map((space) => api.desks(space).catch(() => []))).then((each) => {
      if (current) setDesks(each.flat());
    });
    return () => {
      current = false;
    };
  }, [api, key]);

  return desks;
}

/** The page's desks' names, for task rows' "where" line (DESKS.md, List and Kanban). */
export const DeskNamesContext = createContext<DeskNames>(NO_DESKS);

export const useDeskNames = () => useContext(DeskNamesContext);

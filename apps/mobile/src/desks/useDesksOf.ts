import { createContext, useContext, useEffect, useState } from "react";
import type { Desk } from "life-dashboard-shared-types";
import { type DeskNames, type DeskSpace, NO_DESKS } from "life-dashboard-task-rules";
import { useServices } from "../services";

/**
 * The desks of several Workspaces and projects, as the web's useDesksOf:
 * for naming tasks' desks and picking one. A space that won't load (no
 * manager for this person, or gone) just has none.
 */
export function useDesksOf(spaces: DeskSpace[]): Desk[] {
  const { api } = useServices();
  const [desks, setDesks] = useState<Desk[]>([]);
  const key = spaces.map((space) => `${space.kind}:${space.id}`).join(",");

  useEffect(() => {
    let current = true;
    void Promise.all(spaces.map((space) => api.desks(space).catch(() => []))).then((each) => {
      if (current) setDesks(each.flat());
    });
    return () => {
      current = false;
    };
  }, [api, key]);

  return desks;
}

/** Every desk's name, for task rows' "where" line (DESKS.md, List and Kanban). */
export const DeskNamesContext = createContext<DeskNames>(NO_DESKS);

export const useDeskNames = () => useContext(DeskNamesContext);

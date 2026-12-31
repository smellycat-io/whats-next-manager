import { useCallback, useEffect, useState } from "react";
import { messageOf } from "../errors";
import { useServices } from "../services";

export interface SprintGoals {
  /** Each goal by its sprint's first day; a sprint missing here has none. */
  goals: ReadonlyMap<string, string>;
  error: string | null;
  /** Saves one sprint's goal; a blank one clears it. Resolves to whether it saved. */
  save: (startDate: string, goal: string) => Promise<boolean>;
}

/** A Workspace's sprint goals for sprints starting from `from` to `to`, as on the web (SPRINTS.md). */
export function useSprintGoals(workspaceId: string, from: string, to: string): SprintGoals {
  const { api } = useServices();
  const [goals, setGoals] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.listSprintGoals(workspaceId, from, to).then(
      (loaded) => current && setGoals(new Map(loaded.map((each) => [each.startDate, each.goal]))),
      (loadError) => current && setError(`Couldn't load the sprint goals: ${messageOf(loadError)}`),
    );
    return () => {
      current = false;
    };
  }, [api, workspaceId, from, to]);

  const save = useCallback(
    async (startDate: string, goal: string) => {
      try {
        const saved = await api.saveSprintGoal(workspaceId, startDate, goal);
        setGoals((current) => {
          const next = new Map(current);
          if (saved) next.set(startDate, saved.goal);
          else next.delete(startDate);
          return next;
        });
        setError(null);
        return true;
      } catch (saveError) {
        setError(`Couldn't save the goal: ${messageOf(saveError)}`);
        return false;
      }
    },
    [api, workspaceId],
  );

  return { goals, error, save };
}

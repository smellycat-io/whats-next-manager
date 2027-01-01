import { useCallback, useEffect, useState } from "react";
import type { ProjectSprint } from "life-dashboard-shared-types";
import { type ApiClient, messageOf } from "life-dashboard-api-client";
import { localToday } from "life-dashboard-task-rules";

/** A Workspace's own sprint goals for sprints starting from `from` to `to`, each by its first day (SPRINTS.md). Saved before goals moved to each Project; read only. */
export function useSprintGoals(api: ApiClient, workspaceId: string, from: string, to: string): { goals: ReadonlyMap<string, string>; error: string | null } {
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
  return { goals, error };
}

export interface ProjectSprints {
  /** Each Project's sprints that have a goal or planning, by first day; a sprint missing has neither. */
  sprints: ReadonlyMap<string, ReadonlyMap<string, ProjectSprint>>;
  error: string | null;
  /** Saves one Project's goal for one sprint; a blank one clears it. Resolves to whether it saved. */
  saveGoal: (projectId: string, startDate: string, goal: string) => Promise<boolean>;
  /** Finishes one Project's sprint planning, or undoes it. Resolves to whether it saved. */
  savePlanning: (projectId: string, startDate: string, planned: boolean) => Promise<boolean>;
}

/** One Project's goal for a sprint, or null. */
export function projectGoal(sprints: ProjectSprints["sprints"], projectId: string, startDate: string): string | null {
  return sprints.get(projectId)?.get(startDate)?.goal ?? null;
}

/** Workspace Projects' own sprints starting from `from` to `to`: their goals and planning (LIST.md, Who plans what). */
export function useProjectSprints(api: ApiClient, projectIds: readonly string[], from: string, to: string): ProjectSprints {
  const [sprints, setSprints] = useState<ProjectSprints["sprints"]>(new Map());
  const [error, setError] = useState<string | null>(null);
  const key = projectIds.join(",");

  useEffect(() => {
    let current = true;
    Promise.all(projectIds.map(async (id) => [id, await api.listProjectSprints(id, from, to)] as const)).then(
      (loaded) => current && setSprints(new Map(loaded.map(([id, list]) => [id, new Map(list.map((sprint) => [sprint.startDate, sprint]))]))),
      (loadError) => current && setError(`Couldn't load the sprint goals: ${messageOf(loadError)}`),
    );
    return () => {
      current = false;
    };
  }, [api, key, from, to]);

  // Saves one Project's sprint and shows it as saved.
  const keep = useCallback(async (projectId: string, startDate: string, saving: () => Promise<ProjectSprint>, failed: string) => {
    try {
      const saved = await saving();
      setSprints((all) => new Map(all).set(projectId, new Map(all.get(projectId)).set(startDate, saved)));
      setError(null);
      return true;
    } catch (saveError) {
      setError(`${failed}: ${messageOf(saveError)}`);
      return false;
    }
  }, []);
  const saveGoal = useCallback(
    (projectId: string, startDate: string, goal: string) => keep(projectId, startDate, () => api.saveProjectSprintGoal(projectId, startDate, goal), "Couldn't save the goal"),
    [api, keep],
  );
  const savePlanning = useCallback(
    (projectId: string, startDate: string, planned: boolean) => keep(projectId, startDate, () => api.saveSprintPlanning(projectId, startDate, planned, localToday()), "Couldn't save the planning"),
    [api, keep],
  );

  return { sprints, error, saveGoal, savePlanning };
}

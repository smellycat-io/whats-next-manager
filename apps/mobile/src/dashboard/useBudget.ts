import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { Budget } from "life-dashboard-shared-types";
import { messageOf } from "../errors";
import { useServices } from "../services";

/** A space's budget (Home's is everything the person can see), or nothing while it loads or when `canSee` is false. */
export function useBudget(space: DriveSpace, canSee = true) {
  const { api } = useServices();
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { kind, id } = space;

  const load = useCallback(async () => {
    if (!canSee) return;
    try {
      setBudget(await api.budget({ kind, id }));
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the budget: ${messageOf(loadError)}`);
    }
  }, [api, kind, id, canSee]);

  useEffect(() => {
    setBudget(null);
    void load();
  }, [load]);

  return { budget, error, reload: load };
}

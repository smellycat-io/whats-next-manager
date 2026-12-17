import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { Budget, BudgetLineInput } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

/** A dashboard's budget, reloaded after each change so its totals stay added up. */
export function useBudget(space: DriveSpace, programId?: string) {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBudget(await api.budget(space, programId));
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the budget: ${messageOf(loadError)}`);
    }
  }, [space.kind, space.id, programId]);

  useEffect(() => {
    setBudget(null);
    void load();
  }, [load]);

  async function change(what: string, run: () => Promise<unknown>): Promise<boolean> {
    try {
      await run();
      await load();
      return true;
    } catch (changeError) {
      setError(`Couldn't ${what}: ${messageOf(changeError)}`);
      return false;
    }
  }

  return {
    budget,
    error,
    reload: load,
    add: (line: BudgetLineInput) => change("add the line", () => api.addBudgetLine(space, { ...line, programId })),
    update: (lineId: string, fields: BudgetLineInput) => change("save the line", () => api.updateBudgetLine(space, lineId, fields)),
    remove: (lineId: string) => change("delete the line", () => api.deleteBudgetLine(space, lineId)),
  };
}

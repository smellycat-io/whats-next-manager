import { useCallback, useEffect, useState } from "react";
import type { Epic, EpicInput } from "life-dashboard-shared-types";
import { messageOf } from "../errors";
import { useServices } from "../services";

export interface EpicsState {
  /** Null while loading. */
  epics: Epic[] | null;
  /** Each place's shared order of its epics (EPICS.md, Order). */
  orders: Record<string, string[]>;
  error: string | null;
  create: (fields: EpicInput & Pick<Epic, "name" | "ownerUserId">) => Promise<boolean>;
  update: (epicId: string, fields: EpicInput) => Promise<boolean>;
  saveTaskOrder: (epicId: string, taskIds: string[]) => Promise<void>;
}

/** A Workspace's epics and their orders, as on the web (EPICS.md). Epics are changed and deleted on the web; here they're made, closed and reopened. */
export function useEpics(workspaceId: string): EpicsState {
  const { api } = useServices();
  const [epics, setEpics] = useState<Epic[] | null>(null);
  const [orders, setOrders] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.listEpics(workspaceId).then(
      (loaded) => {
        if (!current) return;
        setEpics(loaded.epics);
        setOrders(loaded.orders);
      },
      (loadError) => current && setError(`Couldn't load the epics: ${messageOf(loadError)}`),
    );
    return () => {
      current = false;
    };
  }, [api, workspaceId]);

  /** Runs a change, saying what went wrong if it fails. */
  const attempt = useCallback(async <T,>(what: string, change: () => Promise<T>): Promise<T | null> => {
    try {
      const result = await change();
      setError(null);
      return result;
    } catch (saveError) {
      setError(`Couldn't ${what}: ${messageOf(saveError)}`);
      return null;
    }
  }, []);

  return {
    epics,
    orders,
    error,
    create: async (fields) => {
      const made = await attempt("make the epic", () => api.createEpic(workspaceId, fields));
      if (made) setEpics((current) => [...(current ?? []), made]);
      return made !== null;
    },
    update: async (epicId, fields) => {
      const saved = await attempt("save the epic", () => api.updateEpic(workspaceId, epicId, fields));
      if (saved) setEpics((current) => (current ?? []).map((epic) => (epic.id === saved.id ? saved : epic)));
      return saved !== null;
    },
    saveTaskOrder: async (epicId, taskIds) => {
      setEpics((current) => (current ?? []).map((epic) => (epic.id === epicId ? { ...epic, taskIds } : epic)));
      await attempt("save the new order", () => api.saveEpicTaskOrder(workspaceId, epicId, taskIds));
    },
  };
}

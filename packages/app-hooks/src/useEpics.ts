import { useCallback, useEffect, useState } from "react";
import type { Epic, EpicInput } from "life-dashboard-shared-types";
import { type ApiClient, messageOf } from "life-dashboard-api-client";

export interface EpicsState {
  /** Null while loading. */
  epics: Epic[] | null;
  /** Each place's shared order of its epics (EPICS.md, Order). */
  orders: Record<string, string[]>;
  error: string | null;
  create: (fields: EpicInput & Pick<Epic, "name" | "ownerUserId">) => Promise<Epic | null>;
  update: (epicId: string, fields: EpicInput) => Promise<boolean>;
  /** Resolves to whether it's gone. */
  remove: (epicId: string) => Promise<boolean>;
  saveOrder: (place: string, epicIds: string[]) => Promise<void>;
  saveTaskOrder: (epicId: string, taskIds: string[]) => Promise<void>;
}

/** A Workspace's epics and their orders (EPICS.md); none for a task outside a Workspace. A new order shows at once. */
export function useEpics(api: ApiClient, workspaceId: string | null): EpicsState {
  const [epics, setEpics] = useState<Epic[] | null>(null);
  const [orders, setOrders] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setEpics(workspaceId ? null : []);
    if (!workspaceId) return;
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

  const replace = (saved: Epic) => setEpics((current) => (current ?? []).map((epic) => (epic.id === saved.id ? saved : epic)));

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
      const made = await attempt("make the epic", () => api.createEpic(workspaceId!, fields));
      if (made) setEpics((current) => [...(current ?? []), made]);
      return made;
    },
    update: async (epicId, fields) => {
      const saved = await attempt("save the epic", () => api.updateEpic(workspaceId!, epicId, fields));
      if (saved) replace(saved);
      return saved !== null;
    },
    remove: async (epicId) => {
      const done = await attempt("delete the epic", () => api.deleteEpic(workspaceId!, epicId));
      if (done) setEpics((current) => (current ?? []).filter((epic) => epic.id !== epicId));
      return done !== null;
    },
    saveOrder: async (place, epicIds) => {
      setOrders((current) => ({ ...current, [place]: epicIds }));
      await attempt("save the new order", () => api.saveEpicOrder(workspaceId!, place, epicIds));
    },
    saveTaskOrder: async (epicId, taskIds) => {
      setEpics((current) => (current ?? []).map((epic) => (epic.id === epicId ? { ...epic, taskIds } : epic)));
      await attempt("save the new order", () => api.saveEpicTaskOrder(workspaceId!, epicId, taskIds));
    },
  };
}

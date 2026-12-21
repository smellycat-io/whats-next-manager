import { useCallback, useEffect, useState } from "react";
import type { Desk, DeskInput, DriveItem } from "life-dashboard-shared-types";
import type { DeskSpace } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";

/**
 * A Workspace's or project's desks (DESKS.md) and its Documents, where
 * their reports are, reloaded after each change.
 */
export function useDesks(space: DeskSpace) {
  const [desks, setDesks] = useState<Desk[] | null>(null);
  const [documents, setDocuments] = useState<DriveItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [loaded, items] = await Promise.all([api.desks(space), api.listDrive(space)]);
      setDesks(loaded);
      setDocuments(items);
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load the desks: ${messageOf(loadError)}`);
    }
  }, [space.kind, space.id]);

  useEffect(() => {
    setDesks(null);
    void load();
  }, [load]);

  async function change<T>(what: string, run: () => Promise<T>): Promise<T | null> {
    try {
      const result = await run();
      await load();
      return result;
    } catch (changeError) {
      setError(`Couldn't ${what}: ${messageOf(changeError)}`);
      return null;
    }
  }

  return {
    desks,
    documents,
    error,
    reload: load,
    add: (fields: DeskInput) => change("add the desk", () => api.addDesk(space, fields)),
    update: (deskId: string, fields: DeskInput) => change("save the desk", () => api.updateDesk(space, deskId, fields)),
    remove: (deskId: string) => change("delete the desk", () => api.deleteDesk(space, deskId).then(() => true)),
  };
}

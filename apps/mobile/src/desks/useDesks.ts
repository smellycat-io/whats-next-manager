import { useCallback, useEffect, useState } from "react";
import type { Desk, DriveItem } from "life-dashboard-shared-types";
import type { DeskSpace } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { useServices } from "../services";

/**
 * A Workspace's or project's desks (DESKS.md) and its Documents, where
 * their reports are, as the web's useDesks; reloaded after each change.
 */
export function useDesks(space: DeskSpace) {
  const { api } = useServices();
  const [desks, setDesks] = useState<Desk[] | null>(null);
  const [documents, setDocuments] = useState<DriveItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [loaded, items] = await Promise.all([api.desks(space), api.listDrive(space)]);
      setDesks(loaded);
      setDocuments(items);
      setError(null);
    } catch (loadError) {
      // Someone who can't see the space's manager has no desks to see.
      setDesks((current) => current ?? []);
      setError(`Couldn't load the desks: ${messageOf(loadError)}`);
    }
  }, [api, space.kind, space.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function change<T>(what: string, run: () => Promise<T>): Promise<T | null> {
    try {
      const result = await run();
      await reload();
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
    reload,
    checkGaps: (deskId: string) => change("check for gaps", () => api.checkDeskGaps(space, deskId)),
    handleGap: (deskId: string, gapId: string) => change("mark the gap handled", () => api.handleDeskGap(space, deskId, gapId)),
    research: (deskId: string, text: string) => change("ask for research", () => api.startChat(space, { text: `Write a report on this gap: ${text}`, deskId })),
  };
}

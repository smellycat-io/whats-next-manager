import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { DriveItem, DriveItemInput, DriveItemUpdate } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

/** A space's Drive: its items (without note bodies) and the changes to them. */
export function useDrive(space: DriveSpace) {
  const { kind, id } = space;
  const [items, setItems] = useState<DriveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .listDrive({ kind, id })
      .then((loaded) => current && setItems(loaded))
      .catch((loadError) => current && setError(`Couldn't load the documents: ${messageOf(loadError)}`))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [kind, id]);

  /** Runs a change, reporting a failure as `failure: <reason>`; resolves to its result, or null when it failed. */
  const attempt = useCallback(async <T>(change: () => Promise<T>, failure: string): Promise<T | null> => {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return null;
    }
  }, []);

  const withoutBody = ({ body: _body, ...item }: DriveItem): DriveItem => item;
  const replace = (changed: DriveItem) => setItems((all) => all.map((item) => (item.id === changed.id ? withoutBody(changed) : item)));

  async function create(input: DriveItemInput) {
    const created = await attempt(() => api.createDriveItem(space, input), `Couldn't add "${input.name}"`);
    if (created) setItems((all) => [...all, withoutBody(created)]);
    return created;
  }

  async function update(itemId: string, change: DriveItemUpdate) {
    const updated = await attempt(() => api.updateDriveItem(space, itemId, change), "Couldn't save it");
    if (updated) replace(updated);
    return updated;
  }

  async function remove(itemId: string) {
    // The server takes everything inside a folder along, so the list is reloaded to match.
    const left = await attempt(async () => {
      await api.deleteDriveItem(space, itemId);
      return api.listDrive(space);
    }, "Couldn't delete it");
    if (left) setItems(left);
  }

  return { items, loading, error, create, update, remove };
}

export type DriveState = ReturnType<typeof useDrive>;

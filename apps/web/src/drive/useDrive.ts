import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { DRIVE_FILE_MAX_BYTES, type DriveItem, type DriveItemInput, type DriveItemUpdate } from "life-dashboard-shared-types";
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

  /** Uploads a file straight to storage, showing it as uploading until it's there. */
  async function upload(file: File, parentId: string | null) {
    const failure = `Couldn't upload "${file.name}"`;
    if (file.size > DRIVE_FILE_MAX_BYTES) {
      setError(`${failure}: a file can be up to ${DRIVE_FILE_MAX_BYTES / 1024 / 1024} MB`);
      return;
    }
    const mimeType = file.type || "application/octet-stream";
    const started = await attempt(() => api.startDriveUpload(space, { name: file.name, mimeType, size: file.size, parentId }), failure);
    if (!started) return;
    setItems((all) => [...all, started.item]);
    const finished = await attempt(async () => {
      const stored = await fetch(started.uploadUrl, { method: "PUT", headers: { "Content-Type": mimeType }, body: file });
      if (!stored.ok) throw new Error(`storage answered ${stored.status}`);
      return api.finishDriveUpload(space, started.item.id);
    }, failure);
    if (finished) replace(finished);
  }

  /**
   * Opens a file in a new tab: images, PDFs and text show there, anything
   * else downloads. The tab opens before the link is fetched, while the
   * click still counts, so pop-up blockers let it through.
   */
  async function open(itemId: string) {
    const tab = window.open("", "_blank");
    const link = await attempt(() => api.driveFileUrl(space, itemId), "Couldn't open it");
    if (!tab) return;
    if (!link) {
      tab.close();
      return;
    }
    tab.opener = null;
    tab.location.href = link.url;
  }

  async function remove(itemId: string) {
    // The server takes everything inside a folder along, so the list is reloaded to match.
    const left = await attempt(async () => {
      await api.deleteDriveItem(space, itemId);
      return api.listDrive(space);
    }, "Couldn't delete it");
    if (left) setItems(left);
  }

  return { items, loading, error, create, update, upload, open, remove };
}

export type DriveState = ReturnType<typeof useDrive>;

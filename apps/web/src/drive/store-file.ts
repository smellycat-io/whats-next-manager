import type { DriveSpace } from "life-dashboard-api-client";
import { DRIVE_FILE_MAX_BYTES, type DriveItem } from "life-dashboard-shared-types";
import { api } from "../api";

/**
 * Puts a file in a space's Drive: its item first, then the bytes straight
 * to storage. `onStarted` shows the item while it uploads.
 */
export async function storeFile(space: DriveSpace, file: File, parentId: string | null, onStarted: (item: DriveItem) => void = () => undefined): Promise<DriveItem> {
  if (file.size > DRIVE_FILE_MAX_BYTES) throw new Error(`a file can be up to ${DRIVE_FILE_MAX_BYTES / 1024 / 1024} MB`);
  const mimeType = file.type || "application/octet-stream";
  const started = await api.startDriveUpload(space, { name: file.name, mimeType, size: file.size, parentId });
  onStarted(started.item);
  const stored = await fetch(started.uploadUrl, { method: "PUT", headers: { "Content-Type": mimeType }, body: file });
  if (!stored.ok) throw new Error(`storage answered ${stored.status}`);
  return api.finishDriveUpload(space, started.item.id);
}

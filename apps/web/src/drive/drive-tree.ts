import type { DriveItem } from "life-dashboard-shared-types";

/** A folder's items, folders first, then by name (as Google Drive sorts). */
export function childrenOf(items: DriveItem[], parentId: string | null): DriveItem[] {
  return items
    .filter((item) => item.parentId === parentId)
    .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || a.name.localeCompare(b.name));
}

/** The folders from the top down to `folderId`, itself included. */
export function pathTo(items: DriveItem[], folderId: string | null): DriveItem[] {
  const path: DriveItem[] = [];
  for (let id = folderId; id; ) {
    const folder = items.find((item) => item.id === id);
    if (!folder) break;
    path.unshift(folder);
    id = folder.parentId;
  }
  return path;
}

/** Where `moving` could go: every folder but itself, anything inside it, and where it already is; labelled by path. */
export function moveTargets(items: DriveItem[], moving: DriveItem): { id: string; label: string }[] {
  return items
    .filter((item) => item.kind === "folder" && item.id !== moving.parentId)
    .map((folder) => ({ folder, path: pathTo(items, folder.id) }))
    .filter(({ path }) => !path.some((step) => step.id === moving.id))
    .map(({ folder, path }) => ({ id: folder.id, label: path.map((step) => step.name).join(" / ") }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

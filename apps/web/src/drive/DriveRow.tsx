import { useState, type DragEvent } from "react";
import type { DriveItem } from "life-dashboard-shared-types";
import { ConfirmButton } from "../projects/ConfirmButton";
import { moveTargets } from "./drive-tree";
import type { DriveState } from "./useDrive";

/** What an item carries while dragged onto a folder to move it. */
export const DRIVE_ITEM_DRAG_TYPE = "application/x-drive-item";

/**
 * Handles a drop onto a folder (or the top of Documents, `folderId` null):
 * an item from the list moves there, files from the computer upload there.
 */
export function dropInto(drive: DriveState, folderId: string | null, event: DragEvent): void {
  event.preventDefault();
  event.stopPropagation();
  const itemId = event.dataTransfer.getData(DRIVE_ITEM_DRAG_TYPE);
  if (itemId) {
    const item = drive.items.find((other) => other.id === itemId);
    if (item && item.id !== folderId && item.parentId !== folderId) void drive.update(itemId, { parentId: folderId });
    return;
  }
  [...event.dataTransfer.files].forEach((file) => void drive.upload(file, folderId));
}

interface DriveRowProps {
  item: DriveItem;
  drive: DriveState;
  canEdit: boolean;
  onOpen: () => void;
}

/**
 * One folder, note or file in a folder's list, with renaming, moving and
 * deleting for those who can edit. Items drag onto folders to move; a
 * folder takes files dropped from the computer.
 */
export function DriveRow({ item, drive, canEdit, onOpen }: DriveRowProps) {
  const [renaming, setRenaming] = useState(false);
  const [dropping, setDropping] = useState(false);
  const isFolder = item.kind === "folder";
  const uploading = item.uploadState === "uploading";
  const targets = canEdit ? moveTargets(drive.items, item) : [];
  const TOP = "top";

  function rename(name: string) {
    setRenaming(false);
    if (name.trim() && name.trim() !== item.name) void drive.update(item.id, { name: name.trim() });
  }

  return (
    <li
      className={`drive-row${dropping ? " dropping" : ""}`}
      draggable={canEdit && !renaming && !uploading}
      onDragStart={(event) => {
        event.dataTransfer.setData(DRIVE_ITEM_DRAG_TYPE, item.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      {...(isFolder && canEdit
        ? {
            onDragOver: (event: DragEvent) => {
              event.preventDefault();
              event.stopPropagation();
              setDropping(true);
            },
            onDragLeave: () => setDropping(false),
            onDrop: (event: DragEvent) => {
              setDropping(false);
              dropInto(drive, item.id, event);
            },
          }
        : {})}
    >
      <span className="drive-kind" aria-hidden="true">
        {isFolder ? "▸" : item.kind === "note" ? "≡" : "▫"}
      </span>
      {renaming ? (
        <input
          aria-label={`Rename ${item.name}`}
          defaultValue={item.name}
          autoFocus
          onBlur={(event) => rename(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") setRenaming(false);
          }}
        />
      ) : (
        <button
          type="button"
          className="drive-name"
          disabled={uploading}
          onClick={onOpen}
          onKeyDown={(event) => {
            if (canEdit && event.key === "F2") setRenaming(true);
          }}
        >
          {item.name}
        </button>
      )}
      {item.size !== undefined && <span className="hint">{uploading ? "Uploading…" : sizeLabel(item.size)}</span>}
      <span className="hint">{new Date(item.updatedAt).toLocaleDateString()}</span>
      {canEdit && (
        <span className="drive-actions">
          <button type="button" className="quiet" aria-label={`Rename ${item.name}`} title="Rename (F2)" onClick={() => setRenaming(true)}>
            ✎ Rename
          </button>
          {(item.parentId !== null || targets.length > 0) && (
            <select
              aria-label={`Move ${item.name}`}
              value=""
              onChange={(event) => void drive.update(item.id, { parentId: event.target.value === TOP ? null : event.target.value })}
            >
              <option value="" disabled>
                Move to…
              </option>
              {item.parentId !== null && <option value={TOP}>Top of Documents</option>}
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.label}
                </option>
              ))}
            </select>
          )}
          <ConfirmButton confirmLabel={isFolder ? "Delete it and what's in it" : "Delete it"} onConfirm={() => void drive.remove(item.id)}>
            Delete
          </ConfirmButton>
        </span>
      )}
    </li>
  );
}

/** A file size the way people read it: 820 KB, 3.4 MB. */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

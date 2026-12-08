import { useState } from "react";
import type { DriveItem } from "life-dashboard-shared-types";
import { ConfirmButton } from "../projects/ConfirmButton";
import { moveTargets } from "./drive-tree";
import type { DriveState } from "./useDrive";

interface DriveRowProps {
  item: DriveItem;
  drive: DriveState;
  canEdit: boolean;
  onOpen: () => void;
}

/** One folder or note in a folder's list, with renaming, moving and deleting for those who can edit. */
export function DriveRow({ item, drive, canEdit, onOpen }: DriveRowProps) {
  const [renaming, setRenaming] = useState(false);
  const isFolder = item.kind === "folder";
  const uploading = item.uploadState === "uploading";
  const targets = canEdit ? moveTargets(drive.items, item) : [];
  const TOP = "top";

  function rename(name: string) {
    setRenaming(false);
    if (name.trim() && name.trim() !== item.name) void drive.update(item.id, { name: name.trim() });
  }

  return (
    <li className="drive-row">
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
        <button type="button" className="drive-name" disabled={uploading} onClick={onOpen}>
          {item.name}
        </button>
      )}
      {item.size !== undefined && <span className="hint">{uploading ? "Uploading…" : sizeLabel(item.size)}</span>}
      <span className="hint">{new Date(item.updatedAt).toLocaleDateString()}</span>
      {canEdit && (
        <span className="drive-actions">
          <button type="button" className="quiet" onClick={() => setRenaming(true)}>
            Rename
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

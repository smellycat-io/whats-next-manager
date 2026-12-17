import { useRef, useState, type FormEvent } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { DriveItemInput } from "life-dashboard-shared-types";
import { childrenOf, pathTo } from "./drive-tree";
import { DriveRow, dropInto } from "./DriveRow";
import { NoteEditor } from "./NoteEditor";
import { useDrive } from "./useDrive";

interface DrivePageProps {
  space: DriveSpace;
  /** False for a shared space's viewers: they read, and change nothing. */
  canEdit: boolean;
}

/** A space's Documents: folders and notes, for the user and the space's AI manager (AI-MANAGER.md). */
export function DrivePage({ space, canEdit }: DrivePageProps) {
  const drive = useDrive(space);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [adding, setAdding] = useState<DriveItemInput["kind"] | null>(null);
  const [newName, setNewName] = useState("");
  const filePicker = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);

  if (openNoteId) {
    return <NoteEditor space={space} noteId={openNoteId} drive={drive} canEdit={canEdit} onBack={() => setOpenNoteId(null)} />;
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!adding || !newName.trim()) return;
    const created = await drive.create({ kind: adding, name: newName.trim(), parentId: folderId });
    if (!created) return;
    setAdding(null);
    setNewName("");
    if (created.kind === "note") setOpenNoteId(created.id);
  }

  const path = pathTo(drive.items, folderId);
  const shown = childrenOf(drive.items, folderId);

  return (
    <section
      className={`drive${dropping ? " dropping" : ""}`}
      aria-label="Documents"
      onDragOver={(event) => {
        if (!canEdit) return;
        event.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        setDropping(false);
        if (canEdit) dropInto(drive, folderId, event);
      }}
    >
      <nav className="drive-path" aria-label="Folder">
        <button
          type="button"
          className="quiet"
          aria-current={folderId === null ? "page" : undefined}
          onClick={() => setFolderId(null)}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => canEdit && dropInto(drive, null, event)}
        >
          Documents
        </button>
        {path.map((folder) => (
          <span key={folder.id}>
            {" / "}
            <button
              type="button"
              className="quiet"
              aria-current={folder.id === folderId ? "page" : undefined}
              onClick={() => setFolderId(folder.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => canEdit && dropInto(drive, folder.id, event)}
            >
              {folder.name}
            </button>
          </span>
        ))}
      </nav>
      {canEdit &&
        (adding ? (
          <form className="drive-new" onSubmit={(event) => void add(event)}>
            <input
              aria-label={adding === "folder" ? "New folder name" : "New note name"}
              placeholder={adding === "folder" ? "Folder name" : "Note name, e.g. Standup, Dec 7"}
              value={newName}
              autoFocus
              onChange={(event) => setNewName(event.target.value)}
            />
            <button type="submit" disabled={!newName.trim()}>
              Add
            </button>
            <button type="button" className="quiet" onClick={() => setAdding(null)}>
              Cancel
            </button>
          </form>
        ) : (
          <div className="drive-new">
            <button type="button" onClick={() => setAdding("note")}>
              + New note
            </button>
            <button type="button" className="quiet" onClick={() => setAdding("folder")}>
              + New folder
            </button>
            <button type="button" className="quiet" onClick={() => filePicker.current?.click()}>
              Upload files
            </button>
            <span className="hint">or drag files here</span>
            <input
              ref={filePicker}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                files.forEach((file) => void drive.upload(file, folderId));
              }}
            />
          </div>
        ))}
      {drive.error && <p className="status error">{drive.error}</p>}
      {drive.loading ? (
        <p className="empty">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="empty">{folderId ? "This folder is empty." : "No documents yet. Drag files here, or add a note. Notes and files here give the space's AI manager its context."}</p>
      ) : (
        <ul className="drive-list">
          {shown.map((item) => (
            <DriveRow
              key={item.id}
              item={item}
              drive={drive}
              canEdit={canEdit}
              onOpen={() => {
                if (item.kind === "folder") setFolderId(item.id);
                else if (item.kind === "note") setOpenNoteId(item.id);
                else void drive.open(item.id);
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

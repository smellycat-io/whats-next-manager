import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { DriveItem } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { ConfirmButton } from "../projects/ConfirmButton";
import type { DriveState } from "./useDrive";

interface NoteEditorProps {
  space: DriveSpace;
  noteId: string;
  drive: DriveState;
  canEdit: boolean;
  onBack: () => void;
}

/** One note, read or edited in Markdown. Saving writes the whole note; the last save wins. */
export function NoteEditor({ space, noteId, drive, canEdit: canEditSpace, onBack }: NoteEditorProps) {
  const [note, setNote] = useState<DriveItem | null>(null);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getDriveItem(space, noteId)
      .then((loaded) => {
        setNote(loaded);
        setName(loaded.name);
        setBody(loaded.body ?? "");
      })
      .catch((error) => setLoadError(`Couldn't open the note: ${messageOf(error)}`));
  }, [noteId]); // One editor stays on one space.

  // An archived transcript reads like any note but can't be edited.
  const canEdit = canEditSpace && note?.readOnly !== true;
  const changed = note !== null && (name.trim() !== note.name || body !== (note.body ?? ""));

  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    const saved = await drive.update(noteId, { name: name.trim(), body });
    if (saved) setNote(saved);
    setSaving(false);
  }

  return (
    <section className="note-editor" aria-label="Note">
      <div className="note-editor-bar">
        {changed ? (
          <ConfirmButton confirmLabel="Discard changes" onConfirm={onBack}>
            ← Back
          </ConfirmButton>
        ) : (
          <button type="button" className="quiet" onClick={onBack}>
            ← Back
          </button>
        )}
        {note && <span className="hint">{note.readOnly ? "Archived transcript, read-only" : `Edited ${new Date(note.updatedAt).toLocaleString()}`}</span>}
        {canEdit && (
          <button type="button" disabled={!changed || saving || !name.trim()} onClick={() => void save()}>
            {saving ? "Saving…" : "Save"}
          </button>
        )}
      </div>
      {loadError && <p className="status error">{loadError}</p>}
      {drive.error && <p className="status error">{drive.error}</p>}
      {note && (
        <>
          <input className="note-name" aria-label="Note name" value={name} readOnly={!canEdit} onChange={(event) => setName(event.target.value)} />
          <textarea
            className="note-body"
            aria-label="Note text"
            placeholder={canEdit ? "Write in Markdown: meeting notes, decisions, anything the AI manager should know." : ""}
            value={body}
            readOnly={!canEdit}
            onChange={(event) => setBody(event.target.value)}
          />
        </>
      )}
    </section>
  );
}

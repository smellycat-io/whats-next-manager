import { useRef, useState, type DragEvent, type FormEvent } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerQuestion } from "life-dashboard-shared-types";
import { api } from "../api";
import { storeFile } from "../drive/store-file";
import { messageOf } from "../errors";

/** Longer than a question can be: a paste this long is saved as a note and attached. */
const PASTE_AS_NOTE_CHARS = 20_000;

interface ComposerProps {
  space: DriveSpace;
  label: string;
  placeholder: string;
  submitLabel: string;
  /** Sends the question; false if it didn't go, so the box keeps what was typed. */
  onSend: (question: ManagerQuestion) => Promise<boolean>;
  disabled?: boolean;
}

/**
 * Where people ask the manager, or drop in notes and files for it to file:
 * attached files and long pastes go into the space's Documents first, and
 * the question names them (AI-MANAGER.md, Dropping things in).
 */
export function Composer({ space, label, placeholder, submitLabel, onSend, disabled = false }: ComposerProps) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const add = (chosen: FileList | null) => setFiles((all) => [...all, ...Array.from(chosen ?? [])]);

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    add(event.dataTransfer.files);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const attachmentIds: string[] = [];
      for (const [index, file] of files.entries()) {
        setBusy(`Saving ${file.name} to Documents (${index + 1} of ${files.length})…`);
        attachmentIds.push((await storeFile(space, file, null)).id);
      }
      let question = text.trim();
      if (question.length > PASTE_AS_NOTE_CHARS) {
        setBusy("Saving the pasted notes to Documents…");
        const name = `Pasted notes ${new Date().toLocaleString()}`;
        attachmentIds.push((await api.createDriveItem(space, { kind: "note", name, body: question })).id);
        question = "";
      }
      setBusy(null);
      // Files already saved stay in Documents even if asking fails.
      setFiles([]);
      if (await onSend({ text: question || undefined, attachmentIds: attachmentIds.length ? attachmentIds : undefined })) setText("");
    } catch (sendError) {
      setError(`Couldn't save that: ${messageOf(sendError)}`);
    } finally {
      setBusy(null);
    }
  }

  const empty = !text.trim() && files.length === 0;
  return (
    <form
      className={`chat-composer${dragging ? " dragging" : ""}`}
      onSubmit={(event) => void send(event)}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <div className="chat-composer-box">
        <textarea aria-label={label} placeholder={placeholder} value={text} onChange={(event) => setText(event.target.value)} rows={2} />
        {files.length > 0 && (
          <ul className="chat-attachments">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                {file.name}
                <button type="button" className="quiet" aria-label={`Remove ${file.name}`} onClick={() => setFiles((all) => all.filter((_, at) => at !== index))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {busy && <p className="chat-meta">{busy}</p>}
        {error && <p className="status error">{error}</p>}
      </div>
      <input ref={picker} type="file" multiple hidden onChange={(event) => add(event.target.files)} />
      <button type="button" className="outline-button" onClick={() => picker.current?.click()} disabled={busy !== null}>
        Attach
      </button>
      <button type="submit" disabled={empty || disabled || busy !== null}>
        {submitLabel}
      </button>
    </form>
  );
}

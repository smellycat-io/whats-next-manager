import { useState, type FormEvent } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { api } from "../api";
import { messageOf } from "../errors";

/** A Project dashboard's Add program (in its Programs header): a new Programs row on its tracker (TRACKER.md). */
export function AddProgramForm({ space, onAdded, onClose }: { space: DriveSpace; onAdded: () => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await api.addTrackerRow(space, { tab: "programs", cells: { name: trimmed } });
      await onAdded();
      onClose();
    } catch (addError) {
      setError(`Couldn't add the program: ${messageOf(addError)}`);
      setBusy(false);
    }
  }

  return (
    <div className="add-project">
      <form onSubmit={add} aria-label="New program">
        <input autoFocus aria-label="New program name" placeholder="New program name" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" disabled={busy || !name.trim()}>
          Add
        </button>
      </form>
      {error && <p className="status error">{error}</p>}
      <button type="button" className="quiet" onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

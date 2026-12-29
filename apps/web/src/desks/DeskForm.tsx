import { useState, type FormEvent } from "react";
import type { DeskInput } from "life-dashboard-shared-types";

interface DeskFormProps {
  initial?: DeskInput;
  submitLabel: string;
  /** Resolves true once saved, so the form can close. */
  onSave: (fields: DeskInput) => Promise<boolean>;
  onCancel: () => void;
  /** Offer "Anyone in the Workspace can ask to join": for a desk in a Workspace (PERMISSIONS.md, Profiles). */
  askToJoin?: boolean;
}

/** A desk's name and what it covers: New desk, and Desk settings. */
export function DeskForm({ initial, submitLabel, onSave, onCancel, askToJoin = false }: DeskFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [covers, setCovers] = useState(initial?.covers ?? "");
  const [joinable, setJoinable] = useState(initial?.joinable ?? false);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    await onSave({ name, covers, ...(askToJoin ? { joinable } : {}) });
    setSaving(false);
  }

  return (
    <form className="desk-form" onSubmit={(event) => void submit(event)}>
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Trust formation" required maxLength={80} autoFocus />
      </label>
      <label>
        What this desk covers
        <textarea value={covers} onChange={(event) => setCovers(event.target.value)} rows={3} placeholder="What it researches and keeps moving. The manager uses this to decide what counts as a gap." />
      </label>
      {askToJoin && (
        <label className="check">
          <input type="checkbox" checked={joinable} onChange={(event) => setJoinable(event.target.checked)} /> Anyone in the Workspace can ask to join
        </label>
      )}
      <div className="desk-form-actions">
        <button type="submit" className="primary" disabled={saving || !name.trim()}>
          {submitLabel}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

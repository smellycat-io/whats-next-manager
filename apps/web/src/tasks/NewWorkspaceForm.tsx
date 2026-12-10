import { useState, type FormEvent } from "react";
import type { Workspace } from "life-dashboard-shared-types";
import { NewFormActions } from "./NewAreaForm";

interface NewWorkspaceFormProps {
  onCreate: (name: string) => Promise<Workspace | null>;
  /** Called with the new Workspace once saved, or with nothing on Cancel. */
  onDone: (workspace?: Workspace) => void;
}

/** The sidebar's small form for a new Workspace: just its name; the user becomes its owner. */
export function NewWorkspaceForm({ onCreate, onDone }: NewWorkspaceFormProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    const created = await onCreate(trimmed);
    setSaving(false);
    if (created) onDone(created);
  }

  return (
    <form className="nav-new" onSubmit={submit} aria-label="New Workspace">
      <input autoFocus aria-label="New Workspace name" placeholder="Workspace name, e.g. a company" value={name} onChange={(event) => setName(event.target.value)} />
      <NewFormActions disabled={saving || !name.trim()} saving={saving} onCancel={() => onDone()} />
    </form>
  );
}

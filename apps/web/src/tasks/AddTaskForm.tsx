import { useState, type FormEvent } from "react";
import type { TaskDirectory } from "./directory";
import { EMPTY_DRAFT, lockedAreaIds, placementFromDraft, type Placement } from "./placement";
import { PlacementPicker } from "./PlacementPicker";

interface AddTaskFormProps {
  directory: TaskDirectory;
  /** Resolves true once the task is saved, so the form can clear. */
  onAdd: (name: string, description: string, placement: Placement) => Promise<boolean>;
}

/** Adds a task to Unsorted, where the dispatcher picks it up, or straight to an Area or project. */
export function AddTaskForm({ directory, onAdd }: AddTaskFormProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const locked = lockedAreaIds(draft, directory.projectsByName());
  const placement = placementFromDraft(draft, locked);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !placement) return;
    setSaving(true);
    if (await onAdd(trimmed, description.trim(), placement)) {
      setName("");
      setDescription("");
      setDraft(EMPTY_DRAFT);
    }
    setSaving(false);
  }

  return (
    <form className="add-task" onSubmit={submit}>
      <input
        aria-label="New task"
        placeholder="Add a task… (end with #agent to hand it to an agent)"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <textarea
        aria-label="Details"
        placeholder="Details (optional)"
        rows={name ? 2 : 1}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <PlacementPicker directory={directory} draft={draft} lockedAreaIds={locked} onChange={setDraft} />
      <button type="submit" disabled={saving || !name.trim() || !placement}>
        {saving ? "Adding…" : "Add"}
      </button>
    </form>
  );
}

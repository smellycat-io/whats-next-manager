import { useState, type FormEvent } from "react";

interface AddTaskFormProps {
  /** Resolves true once the task is saved, so the form can clear. */
  onAdd: (name: string, description: string) => Promise<boolean>;
}

/** Drops a new task into Unsorted, where the dispatcher picks it up. */
export function AddTaskForm({ onAdd }: AddTaskFormProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    if (await onAdd(trimmed, description.trim())) {
      setName("");
      setDescription("");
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
      <button type="submit" disabled={saving || !name.trim()}>
        {saving ? "Adding…" : "Add"}
      </button>
    </form>
  );
}

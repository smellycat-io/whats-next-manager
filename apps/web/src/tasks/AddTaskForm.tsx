import { useState, type FormEvent } from "react";
import type { Subtask } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";
import { ImportanceSelect } from "./ImportanceSelect";
import { EMPTY_DRAFT, lockedAreaIds, placementFromDraft, type Placement } from "./placement";
import { PlacementPicker } from "./PlacementPicker";
import { SubtaskEditor } from "./SubtaskEditor";
import type { NewTask } from "./useTasks";

interface AddTaskFormProps {
  directory: TaskDirectory;
  /** Resolves true once the task is saved, so the form can clear. */
  onAdd: (task: NewTask, placement: Placement) => Promise<boolean>;
}

/** Adds a task to Unsorted, where the dispatcher picks it up, or straight to an Area or project. */
export function AddTaskForm({ directory, onAdd }: AddTaskFormProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [importance, setImportance] = useState<number | null>(null);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const locked = lockedAreaIds(draft, directory.projectsByName());
  const placement = placementFromDraft(draft, locked);

  function clear() {
    setName("");
    setDescription("");
    setDeadline("");
    setImportance(null);
    setSubtasks([]);
    setDraft(EMPTY_DRAFT);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !placement) return;
    setSaving(true);
    const task: NewTask = {
      name: trimmed,
      description: description.trim() || undefined,
      deadline: deadline || undefined,
      importance: importance ?? undefined,
      subtasks,
    };
    if (await onAdd(task, placement)) clear();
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
      <div className="task-details">
        <label>
          Deadline
          <input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
        </label>
        <ImportanceSelect label="Priority within its project" value={importance} onChange={setImportance} />
      </div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} />
      <button type="submit" disabled={saving || !name.trim() || !placement}>
        {saving ? "Adding…" : "Add"}
      </button>
    </form>
  );
}

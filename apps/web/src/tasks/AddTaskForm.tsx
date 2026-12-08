import { useState, type FormEvent } from "react";
import type { Subtask, Task } from "life-dashboard-shared-types";
import { BlockerPicker } from "./BlockerPicker";
import type { TaskDirectory } from "./directory";
import { ImportanceSlider } from "./ImportanceSlider";
import { EMPTY_DRAFT, lockedAreaIds, placementFromDraft, type Placement } from "./placement";
import { PlacementPicker } from "./PlacementPicker";
import { SubtaskEditor } from "./SubtaskEditor";
import type { NewTask } from "./useTasks";

interface AddTaskFormProps {
  directory: TaskDirectory;
  /** Every task, for choosing what the new one waits on. */
  tasks: Task[];
  /** Resolves true once the task is saved, so the form can clear. */
  onAdd: (task: NewTask, placement: Placement) => Promise<boolean>;
  onCancel: () => void;
}

/** "a", "a and b", "a, b and c". */
function listOf(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Adds a task to Unsorted, where the dispatcher picks it up, or straight to an Area or project. */
export function AddTaskForm({ directory, tasks, onAdd, onCancel }: AddTaskFormProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [startDate, setStartDate] = useState("");
  const [blockedByTaskIds, setBlockedByTaskIds] = useState<string[]>([]);
  const [importance, setImportance] = useState<number | null>(null);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const locked = lockedAreaIds(draft, directory.projectsByName());
  const result = placementFromDraft(draft, locked);
  const placement = "missing" in result ? null : result;

  function clear() {
    setName("");
    setDescription("");
    setDeadline("");
    setStartDate("");
    setBlockedByTaskIds([]);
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
      startDate: startDate || undefined,
      blockedByTaskIds,
      importance: importance ?? undefined,
      subtasks,
    };
    if (await onAdd(task, placement)) clear();
    setSaving(false);
  }

  return (
    <form className="add-task" onSubmit={submit}>
      <input
        autoFocus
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
          Start
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label>
          Deadline
          <input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
        </label>
        <ImportanceSlider label="Priority within its project" value={importance} onChange={setImportance} />
        <BlockerPicker
          candidates={tasks.filter((task) => !task.completed)}
          tasks={tasks}
          value={blockedByTaskIds}
          onChange={setBlockedByTaskIds}
        />
      </div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} />
      <div className="add-task-actions">
        <button type="submit" disabled={saving || !name.trim() || !placement}>
          {saving ? "Adding…" : "Add"}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {"missing" in result && (
        <p className="add-task-missing" role="status">
          To add this task, fill in {listOf(result.missing)}.
        </p>
      )}
    </form>
  );
}

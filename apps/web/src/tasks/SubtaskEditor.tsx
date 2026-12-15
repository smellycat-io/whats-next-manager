import { useState, type KeyboardEvent } from "react";
import { SUBTASK_STATUSES, type Subtask, type SubtaskStatus } from "life-dashboard-shared-types";
import { ImportanceSlider } from "./ImportanceSlider";
import { sortSubtasks } from "life-dashboard-task-rules";

interface SubtaskEditorProps {
  subtasks: Subtask[];
  /** Gets the whole new list; the API replaces a task's subtasks as one. */
  onChange: (subtasks: Subtask[]) => void;
}

function newSubtask(name: string): Subtask {
  return { id: crypto.randomUUID(), name, status: "To Do", completed: false, importance: null, deadline: null };
}

/** A task's subtasks, highest priority first: tick, rename, set status, priority and deadline, add and remove. */
export function SubtaskEditor({ subtasks, onChange }: SubtaskEditorProps) {
  const [newName, setNewName] = useState("");

  function update(id: string, fields: Partial<Subtask>) {
    onChange(subtasks.map((subtask) => (subtask.id === id ? { ...subtask, ...fields } : subtask)));
  }

  function setStatus(id: string, status: SubtaskStatus) {
    update(id, { status, completed: status === "Done" });
  }

  function add() {
    const name = newName.trim();
    if (!name) return;
    onChange([...subtasks, newSubtask(name)]);
    setNewName("");
  }

  // Enter adds the subtask instead of submitting the add-task form around it.
  function addOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  }

  return (
    <div className="subtasks">
      <ul>
        {sortSubtasks(subtasks).map((subtask) => (
          <li key={subtask.id} className={subtask.completed ? "completed" : undefined}>
            <input
              type="checkbox"
              aria-label={`${subtask.name} done`}
              checked={subtask.completed}
              onChange={(event) => setStatus(subtask.id, event.target.checked ? "Done" : "To Do")}
            />
            {/* Saved on leaving the field, not per keystroke, since in the task panel each change is an API call. */}
            <input
              aria-label="Subtask name"
              className="subtask-name"
              defaultValue={subtask.name}
              onBlur={(event) => {
                const name = event.target.value.trim();
                if (name && name !== subtask.name) update(subtask.id, { name });
                else event.target.value = subtask.name;
              }}
            />
            <select aria-label="Subtask status" value={subtask.status} onChange={(event) => setStatus(subtask.id, event.target.value as SubtaskStatus)}>
              {SUBTASK_STATUSES.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
            <ImportanceSlider label="Subtask priority" value={subtask.importance} onChange={(importance) => update(subtask.id, { importance })} />
            <input
              type="date"
              aria-label="Subtask deadline"
              value={subtask.deadline ?? ""}
              onChange={(event) => update(subtask.id, { deadline: event.target.value || null })}
            />
            <button
              type="button"
              className="quiet"
              aria-label={`Remove ${subtask.name}`}
              onClick={() => onChange(subtasks.filter((other) => other.id !== subtask.id))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="subtask-add">
        <input aria-label="New subtask" placeholder="Add a subtask…" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={addOnEnter} />
        <button type="button" onClick={add} disabled={!newName.trim()}>
          Add subtask
        </button>
      </div>
    </div>
  );
}

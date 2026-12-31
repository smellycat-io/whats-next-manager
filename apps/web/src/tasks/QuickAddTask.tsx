import { useState, type FormEvent } from "react";
import type { Project } from "life-dashboard-shared-types";
import type { NewTask, TasksState } from "./useTasks";

interface QuickAddTaskProps {
  /** The projects it can go into; with several, the box offers a choice. None: no box. */
  choices: Project[];
  /** What every task added here starts with, such as its desk or epic. */
  fields: Omit<NewTask, "name">;
  placeholder: string;
  tasksState: TasksState;
  /** Given, the box opens with this name (a desk's gap). */
  initialName?: string;
  onAdded?: () => void;
}

/** "Add a task" for a desk or an epic: a name and, when there's a choice, a project; the task starts in it. */
export function QuickAddTask({ choices, fields, placeholder, tasksState, initialName, onAdded }: QuickAddTaskProps) {
  const [open, setOpen] = useState(initialName !== undefined);
  const [name, setName] = useState(initialName ?? "");
  const [projectId, setProjectId] = useState("");
  if (choices.length === 0) return null;
  if (!open) {
    return (
      <button type="button" className="outline-button small" onClick={() => setOpen(true)}>
        Add a task
      </button>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // The pick, or the first choice: the list may have loaded after the form first showed.
    const project = choices.find((each) => each.id === projectId) ?? choices[0];
    if (!name.trim()) return;
    const added = await tasksState.addTask({ ...fields, name: name.trim() }, project.shared ? { sharedProjectId: project.id } : { area: null, project: { projectId: project.id } });
    if (added) {
      setName("");
      setOpen(false);
      onAdded?.();
    }
  }

  return (
    <form className="quick-add-task" onSubmit={(event) => void submit(event)}>
      <input aria-label="Task name" value={name} onChange={(event) => setName(event.target.value)} placeholder={placeholder} autoFocus />
      {choices.length > 1 && (
        <select aria-label="Project" value={projectId || choices[0].id} onChange={(event) => setProjectId(event.target.value)}>
          {choices.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className="primary" disabled={!name.trim()}>
        Add
      </button>
      <button type="button" className="quiet" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}

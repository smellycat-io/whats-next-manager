import { useState, type FormEvent } from "react";
import type { Project, Subtask, Task } from "life-dashboard-shared-types";
import { AssigneePicker } from "../projects/AssigneePicker";
import { DateField } from "./DateField";
import { BlockerPicker } from "./BlockerPicker";
import { type TaskDirectory, leadChoices } from "life-dashboard-task-rules";
import { ImportanceSlider } from "./ImportanceSlider";
import { EMPTY_DRAFT, lockedAreaIds, placementFromDraft } from "./placement";
import { PlacementPicker } from "./PlacementPicker";
import { SubtaskEditor } from "./SubtaskEditor";
import type { NewTask, NewTaskDestination } from "./useTasks";

interface AddTaskFormProps {
  directory: TaskDirectory;
  /** Every task the user can see, for choosing what the new one waits on. */
  tasks: Task[];
  /**
   * Adds straight to this shared Project, with an assignee and no
   * placement; otherwise the task is personal, placed as the form says.
   */
  sharedProject?: Project;
  /** On a Workspace page: the Projects a task can go into, picked in the form. */
  projectChoices?: Project[];
  /** Resolves true once the task is saved, so the form can clear. */
  onAdd: (task: NewTask, destination: NewTaskDestination) => Promise<boolean>;
  onCancel: () => void;
}

/** "a", "a and b", "a, b and c". */
function listOf(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Adds a task to Unsorted, where the dispatcher picks it up, straight to an Area or project, or to a shared Project. */
export function AddTaskForm({ directory, tasks, sharedProject: fixedProject, projectChoices, onAdd, onCancel }: AddTaskFormProps) {
  const [chosenProjectId, setChosenProjectId] = useState(projectChoices?.[0]?.id ?? "");
  const sharedProject = fixedProject ?? projectChoices?.find((project) => project.id === chosenProjectId);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [startDate, setStartDate] = useState("");
  const [blockedByTaskIds, setBlockedByTaskIds] = useState<string[]>([]);
  const [importance, setImportance] = useState<number | null>(null);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [assignedToUserId, setAssignedToUserId] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const locked = lockedAreaIds(draft, directory.personalProjectsByName());
  const result = placementFromDraft(draft, locked);
  const destination: NewTaskDestination | null = sharedProject
    ? { sharedProjectId: sharedProject.id }
    : "missing" in result
      ? null
      : result;
  // What a task added here could wait on: tasks in the same shared Project, or personal ones.
  const here = { projectId: sharedProject?.id ?? null };

  function clear() {
    setName("");
    setDescription("");
    setDeadline("");
    setStartDate("");
    setBlockedByTaskIds([]);
    setImportance(null);
    setSubtasks([]);
    setAssignedToUserId(null);
    setDraft(EMPTY_DRAFT);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !destination) return;
    setSaving(true);
    const task: NewTask = {
      name: trimmed,
      description: description.trim() || undefined,
      deadline: deadline || undefined,
      startDate: startDate || undefined,
      blockedByTaskIds,
      importance: importance ?? undefined,
      subtasks,
      assignedToUserId: assignedToUserId ?? undefined,
    };
    if (await onAdd(task, destination)) clear();
    setSaving(false);
  }

  return (
    <form className="add-task" onSubmit={submit}>
      <input
        autoFocus
        aria-label="New task"
        placeholder={sharedProject ? "Add a task…" : "Add a task… (end with #agent to hand it to an agent)"}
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
      {projectChoices && (
        <label className="field inline">
          Project
          <select value={chosenProjectId} onChange={(event) => setChosenProjectId(event.target.value)}>
            {projectChoices.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {sharedProject ? (
        <label className="field inline">
          Lead
          <AssigneePicker
            label="Lead"
            choices={leadChoices(directory.membersOf(sharedProject.id), [])}
            value={assignedToUserId}
            onChange={setAssignedToUserId}
          />
        </label>
      ) : (
        <PlacementPicker directory={directory} draft={draft} lockedAreaIds={locked} onChange={setDraft} />
      )}
      <div className="task-details">
        <label>
          Start
          <DateField label="Start date" value={startDate || null} onChange={(date) => setStartDate(date ?? "")} />
        </label>
        <label>
          Deadline
          <DateField label="Deadline" value={deadline || null} onChange={(date) => setDeadline(date ?? "")} />
        </label>
        <ImportanceSlider label="Priority within its project" value={importance} onChange={setImportance} />
        <BlockerPicker
          candidates={tasks.filter((task) => !task.completed && directory.canWaitOn(here, task))}
          tasks={tasks}
          value={blockedByTaskIds}
          onChange={setBlockedByTaskIds}
        />
      </div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} />
      <div className="add-task-actions">
        <button type="submit" disabled={saving || !name.trim() || !destination}>
          {saving ? "Adding…" : "Add"}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {!sharedProject && "missing" in result && (
        <p className="add-task-missing" role="status">
          To add this task, fill in {listOf(result.missing)}.
        </p>
      )}
    </form>
  );
}

import type { Task } from "life-dashboard-shared-types";

interface BlockerPickerProps {
  /** Tasks that could block this one: open ones, never the task itself. */
  candidates: Task[];
  /** Every task, to name chosen blockers, including ones done since. */
  tasks: Task[];
  value: string[];
  onChange: (blockedByTaskIds: string[]) => void;
}

/** The tasks that must be done before this one can start: pick from a list, remove with ×. */
export function BlockerPicker({ candidates, tasks, value, onChange }: BlockerPickerProps) {
  const chosen = value.flatMap((id) => tasks.find((task) => task.id === id) ?? []);
  const choices = candidates.filter((task) => !value.includes(task.id)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="blockers">
      {chosen.map((blocker) => (
        <span key={blocker.id} className={`badge blocker${blocker.completed ? " done" : ""}`}>
          {blocker.name}
          <button
            type="button"
            className="quiet"
            aria-label={`Not blocked by ${blocker.name}`}
            onClick={() => onChange(value.filter((id) => id !== blocker.id))}
          >
            ×
          </button>
        </span>
      ))}
      <select
        aria-label="Blocked by"
        value=""
        disabled={choices.length === 0}
        onChange={(event) => event.target.value && onChange([...value, event.target.value])}
      >
        <option value="">{choices.length === 0 ? "No open tasks to wait on" : "Waits on…"}</option>
        {choices.map((task) => (
          <option key={task.id} value={task.id}>
            {task.name}
          </option>
        ))}
      </select>
    </div>
  );
}

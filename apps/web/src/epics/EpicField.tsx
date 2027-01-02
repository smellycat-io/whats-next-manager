import type { Task } from "life-dashboard-shared-types";
import { epicChoices, WORDS, capitalized } from "life-dashboard-task-rules";
import { useEpics } from "life-dashboard-app-hooks";
import { api } from "../api";

interface EpicFieldProps {
  task: Task;
  /** The Workspace of the task's Project. */
  workspaceId: string;
  readOnly: boolean;
  onChange: (epicId: string | null) => void;
}

/** A task's Epic in its details (EPICS.md): its Workspace's open epics, of its Project or of none, and No epic. Nothing when there are none. */
export function EpicField({ task, workspaceId, readOnly, onChange }: EpicFieldProps) {
  const choices = epicChoices(useEpics(api, workspaceId).epics ?? [], task);
  if (choices.length === 0) return null;
  return (
    <>
      <dt>{capitalized(WORDS.epic)}</dt>
      <dd>
        <select aria-label={capitalized(WORDS.epic)} value={task.epicId ?? ""} disabled={readOnly} onChange={(event) => onChange(event.target.value || null)}>
          <option value="">No {WORDS.epic}</option>
          {choices.map((epic) => (
            <option key={epic.id} value={epic.id}>
              {epic.name}
              {epic.status === "Closed" ? " (closed)" : ""}
            </option>
          ))}
        </select>
      </dd>
    </>
  );
}

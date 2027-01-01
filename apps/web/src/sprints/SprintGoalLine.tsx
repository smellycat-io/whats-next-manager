import { type FormEvent, useState } from "react";
import { NO_SPRINT_GOAL, SPRINT_GOAL_MAX } from "life-dashboard-task-rules";

interface SprintGoalLineProps {
  goal: string | null;
  /** Given (whoever can edit the Project's tasks), the goal can be set or changed here. */
  onSave?: (goal: string) => Promise<boolean>;
}

/** A sprint's goal, or "Not picked yet", with Set goal or Change for those who may (SPRINTS.md). */
export function SprintGoalLine({ goal, onSave }: SprintGoalLineProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (editing === null || !onSave) return;
    setSaving(true);
    if (await onSave(editing)) setEditing(null);
    setSaving(false);
  }

  if (editing !== null) {
    return (
      <form className="sprint-goal-form" onSubmit={(event) => void submit(event)}>
        <input aria-label="Sprint goal" value={editing} maxLength={SPRINT_GOAL_MAX} autoFocus placeholder="What this sprint is for" onChange={(event) => setEditing(event.target.value)} />
        <button type="submit" className="outline-button small" disabled={saving}>
          Save
        </button>
        <button type="button" className="link-button" onClick={() => setEditing(null)}>
          Cancel
        </button>
      </form>
    );
  }
  return (
    <p className="sprint-goal">
      {goal ? <span>Goal: {goal}</span> : <span className="sprint-goal-none">{NO_SPRINT_GOAL}</span>}
      {onSave && (
        <button type="button" className="link-button" onClick={() => setEditing(goal ?? "")}>
          {goal ? "Change" : "Set goal"}
        </button>
      )}
    </p>
  );
}

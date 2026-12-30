import type { ProjectMember } from "life-dashboard-shared-types";
import { type TaskPerson, memberName } from "life-dashboard-task-rules";
import { PersonChips } from "../tasks/PersonChips";

interface InvolvedPickerProps {
  /** Those Involved now, as chips. */
  involved: TaskPerson[];
  /** Who can be added: from involvedChoices. */
  choices: ProjectMember[];
  onChange: (involvedUserIds: string[]) => void;
  disabled?: boolean;
}

/** Everyone Involved in a task besides its Lead: pick from a list, take off with ×. */
export function InvolvedPicker({ involved, choices, onChange, disabled }: InvolvedPickerProps) {
  const ids = involved.map((person) => person.userId);
  return (
    <div className="blockers">
      <PersonChips people={involved} onRemove={disabled ? undefined : (userId) => onChange(ids.filter((id) => id !== userId))} />
      <select aria-label="Add someone Involved" value="" disabled={disabled || choices.length === 0} onChange={(event) => event.target.value && onChange([...ids, event.target.value])}>
        <option value="">{choices.length === 0 ? "No one else to add" : "Add someone…"}</option>
        {choices.map((member) => (
          <option key={member.userId} value={member.userId}>
            {member.pending ? `${member.email} (invited)` : memberName(member)}
          </option>
        ))}
      </select>
    </div>
  );
}

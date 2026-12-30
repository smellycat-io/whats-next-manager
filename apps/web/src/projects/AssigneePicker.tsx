import type { ProjectMember } from "life-dashboard-shared-types";
import { memberName } from "life-dashboard-task-rules";

interface AssigneePickerProps {
  /** What the choice is for, e.g. "Lead". */
  label: string;
  /** Who can be picked, e.g. leadChoices; someone invited shows by email. */
  choices: ProjectMember[];
  value: string | null;
  onChange: (userId: string | null) => void;
  disabled?: boolean;
}

/** Chooses one person on a shared Project, such as a task's Lead or its backup person, or no one. */
export function AssigneePicker({ label, choices, value, onChange, disabled }: AssigneePickerProps) {
  return (
    <select aria-label={label} value={value ?? ""} disabled={disabled} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">No one</option>
      {choices.map((member) => (
        <option key={member.userId} value={member.userId}>
          {member.pending ? `${member.email} (invited)` : memberName(member)}
        </option>
      ))}
    </select>
  );
}

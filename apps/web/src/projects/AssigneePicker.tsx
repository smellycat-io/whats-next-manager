import type { ProjectMember } from "life-dashboard-shared-types";
import { memberName } from "life-dashboard-task-rules";
import { canBeAssigned } from "./members";

interface AssigneePickerProps {
  /** What the choice is for, e.g. "Assigned to". */
  label: string;
  members: ProjectMember[];
  value: string | null;
  onChange: (userId: string | null) => void;
  disabled?: boolean;
}

/** Chooses someone on a shared Project who can take tasks (an owner or member), or no one. */
export function AssigneePicker({ label, members, value, onChange, disabled }: AssigneePickerProps) {
  return (
    <select aria-label={label} value={value ?? ""} disabled={disabled} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">No one</option>
      {members.filter(canBeAssigned).map((member) => (
        <option key={member.userId} value={member.userId}>
          {memberName(member)}
        </option>
      ))}
    </select>
  );
}

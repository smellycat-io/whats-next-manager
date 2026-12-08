import type { ProjectMember, ProjectUpdate, SharedProjectSettings } from "life-dashboard-shared-types";
import { IMPORTANCE_MAX, IMPORTANCE_MIN } from "life-dashboard-shared-types";
import { memberName } from "./members";

const CUTOFFS = Array.from({ length: IMPORTANCE_MAX - IMPORTANCE_MIN + 1 }, (_, index) => IMPORTANCE_MIN + index);

interface SharedSettingsProps {
  settings: SharedProjectSettings;
  members: ProjectMember[];
  /** Only owners change settings; everyone else sees them. */
  editable: boolean;
  onSave: (fields: ProjectUpdate) => void;
}

/** Which unassigned tasks reach everyone, and who takes over when someone leaves (COLLABORATION.md). */
export function SharedSettings({ settings, members, editable, onSave }: SharedSettingsProps) {
  const canTakeTasks = members.filter((member) => member.role !== "viewer");
  return (
    <section className="panel-section" aria-label="Settings">
      <h3>Settings</h3>
      <label className="check">
        <input
          type="checkbox"
          disabled={!editable}
          checked={settings.showUnassignedToEveryone}
          onChange={(event) => onSave({ showUnassignedToEveryone: event.target.checked })}
        />
        Show unassigned tasks that need someone to everyone
      </label>
      <label className="field inline">
        Priority that needs someone
        <select
          disabled={!editable || !settings.showUnassignedToEveryone}
          value={settings.unassignedPriorityCutoff}
          onChange={(event) => onSave({ unassignedPriorityCutoff: Number(event.target.value) })}
        >
          {CUTOFFS.map((cutoff) => (
            <option key={cutoff} value={cutoff}>
              {cutoff === IMPORTANCE_MIN ? "P1 only" : `P${cutoff} or higher`}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          disabled={!editable || !settings.showUnassignedToEveryone}
          checked={settings.includeUnassignedDueSoon}
          onChange={(event) => onSave({ includeUnassignedDueSoon: event.target.checked })}
        />
        Also unassigned tasks due within 14 days
      </label>
      <label className="field inline">
        Backup person
        <select
          disabled={!editable}
          value={settings.backupAssigneeUserId ?? ""}
          onChange={(event) => onSave({ backupAssigneeUserId: event.target.value || null })}
        >
          <option value="">No one</option>
          {canTakeTasks.map((member) => (
            <option key={member.userId} value={member.userId}>
              {memberName(member)}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">The backup person gets the tasks of anyone who leaves.</p>
    </section>
  );
}

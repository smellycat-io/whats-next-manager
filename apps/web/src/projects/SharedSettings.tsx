import type { ProjectMember, ProjectUpdate, SharedProjectSettings } from "life-dashboard-shared-types";
import { IMPORTANCE_MAX, IMPORTANCE_MIN } from "life-dashboard-shared-types";
import { canLead } from "life-dashboard-task-rules";
import { AssigneePicker } from "./AssigneePicker";
import { Heading } from "../layout/Heading";

const CUTOFFS = Array.from({ length: IMPORTANCE_MAX - IMPORTANCE_MIN + 1 }, (_, index) => IMPORTANCE_MIN + index);

interface SharedSettingsProps {
  settings: SharedProjectSettings;
  members: ProjectMember[];
  /** Only owners change settings; everyone else sees them. */
  editable: boolean;
  /** In a Workspace, whose people can be offered it (PERMISSIONS.md, Profiles). */
  inWorkspace: boolean;
  onSave: (fields: ProjectUpdate) => void;
}

/** Which unassigned tasks reach everyone, and who takes over when someone leaves (COLLABORATION.md). */
export function SharedSettings({ settings, members, editable, inWorkspace, onSave }: SharedSettingsProps) {
  return (
    <section className="panel-section" aria-label="Settings">
      <Heading level={3}>Settings</Heading>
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
        <AssigneePicker
          label="Backup person"
          choices={members.filter(canLead)}
          disabled={!editable}
          value={settings.backupAssigneeUserId}
          onChange={(backupAssigneeUserId) => onSave({ backupAssigneeUserId })}
        />
      </label>
      <p className="hint">The backup person gets the tasks of anyone who leaves.</p>
      {inWorkspace && (
        <>
          <label className="check">
            <input type="checkbox" disabled={!editable} checked={settings.joinable} onChange={(event) => onSave({ joinable: event.target.checked })} />
            Anyone in the Workspace can ask to join
          </label>
          <p className="hint">People kept out of this Project see it on their profile and can ask; an owner or Manager approves in People.</p>
        </>
      )}
    </section>
  );
}

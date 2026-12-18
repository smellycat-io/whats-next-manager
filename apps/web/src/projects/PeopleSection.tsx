import type { ProjectMember, ProjectRole } from "life-dashboard-shared-types";
import { memberName } from "life-dashboard-task-rules";
import { ConfirmButton } from "./ConfirmButton";
import { ROLE_LABELS, rolesGivenBy } from "./members";
import type { People } from "./usePeople";
import { Heading } from "../layout/Heading";

interface PeopleSectionProps {
  people: People;
  currentUserId: string | null;
  /** The caller's own role here; Owners and Managers change roles and remove people. */
  callerRole: ProjectRole | null;
  canManage: boolean;
  /** What these are the people of. */
  scopeKind: ProjectMember["via"];
}

/**
 * Everyone on a shared Project or Workspace and their roles. On a Project,
 * a Workspace member can be given a role of their own there, higher or
 * lower, or no access, and put back on their Workspace role
 * (PERMISSIONS.md). Managers never change or remove owners. Leaving is
 * under Sharing.
 */
export function PeopleSection({ people, currentUserId, callerRole, canManage, scopeKind }: PeopleSectionProps) {
  const choices = rolesGivenBy(callerRole);
  return (
    <section className="panel-section" aria-label="People">
      <Heading level={3}>People</Heading>
      <ul className="people">
        {people.members.map((member: ProjectMember) => {
          const isYou = member.userId === currentUserId;
          const throughWorkspace = member.via !== scopeKind;
          const workspaceRole = throughWorkspace ? (member.role as ProjectRole) : member.workspaceRole;
          const manageable = canManage && (callerRole === "owner" || member.role !== "owner");
          return (
            <li key={member.userId}>
              <span className="person">
                {memberName(member)}
                {member.email && memberName(member) !== member.email && <span className="hint"> {member.email}</span>}
                {isYou && <span className="hint"> (you)</span>}
                {throughWorkspace && <span className="hint"> · through the Workspace</span>}
                {!throughWorkspace && workspaceRole && <span className="hint"> · {ROLE_LABELS[workspaceRole]} in the Workspace</span>}
              </span>
              {manageable ? (
                <select
                  aria-label={`${memberName(member)}'s role`}
                  value={throughWorkspace ? "workspace" : member.role}
                  onChange={(event) => {
                    const chosen = event.target.value;
                    if (chosen === "workspace") void people.remove(member.userId);
                    else void people.changeRole(member.userId, chosen as ProjectRole | "none");
                  }}
                >
                  {workspaceRole && <option value="workspace">Workspace role ({ROLE_LABELS[workspaceRole]})</option>}
                  {choices.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                  {workspaceRole && <option value="none">{ROLE_LABELS.none}</option>}
                </select>
              ) : (
                <span className="role">{ROLE_LABELS[member.role]}</span>
              )}
              {manageable && !isYou && !workspaceRole && (
                <ConfirmButton confirmLabel="Remove" onConfirm={() => void people.remove(member.userId)}>
                  Remove
                </ConfirmButton>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

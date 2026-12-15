import { PROJECT_ROLES, type ProjectMember } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";
import { memberName } from "life-dashboard-task-rules";
import { ROLE_LABELS } from "./members";
import type { People } from "./usePeople";

interface PeopleSectionProps {
  people: People;
  currentUserId: string | null;
  /** Owners change roles and remove people. */
  isOwner: boolean;
  /** What these are the people of; on a Project, people who reach it through its Workspace are managed there. */
  scopeKind: ProjectMember["via"];
}

/** Everyone on a shared Project and their roles. Leaving is under Sharing. */
export function PeopleSection({ people, currentUserId, isOwner, scopeKind }: PeopleSectionProps) {
  return (
    <section className="panel-section" aria-label="People">
      <h3>People</h3>
      <ul className="people">
        {people.members.map((member: ProjectMember) => {
          const isYou = member.userId === currentUserId;
          const manageable = isOwner && member.via === scopeKind;
          return (
            <li key={member.userId}>
              <span className="person">
                {memberName(member)}
                {isYou && <span className="hint"> (you)</span>}
                {member.via !== scopeKind && <span className="hint"> · through the Workspace</span>}
              </span>
              {manageable ? (
                <select
                  aria-label={`${memberName(member)}'s role`}
                  value={member.role}
                  onChange={(event) => void people.changeRole(member.userId, event.target.value as ProjectMember["role"])}
                >
                  {[...PROJECT_ROLES].reverse().map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="role">{ROLE_LABELS[member.role]}</span>
              )}
              {manageable && !isYou && (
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

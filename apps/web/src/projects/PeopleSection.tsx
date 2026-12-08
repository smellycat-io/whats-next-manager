import { PROJECT_ROLES, type ProjectMember } from "life-dashboard-shared-types";
import { ConfirmButton } from "./ConfirmButton";
import { ROLE_LABELS, memberName } from "./members";
import type { ProjectPeople } from "./useProjectPeople";

interface PeopleSectionProps {
  people: ProjectPeople;
  currentUserId: string | null;
  /** Owners change roles and remove people. */
  isOwner: boolean;
}

/** Everyone on a shared Project and their roles. Leaving is under Sharing. */
export function PeopleSection({ people, currentUserId, isOwner }: PeopleSectionProps) {
  return (
    <section className="panel-section" aria-label="People">
      <h3>People</h3>
      <ul className="people">
        {people.members.map((member: ProjectMember) => {
          const isYou = member.userId === currentUserId;
          return (
            <li key={member.userId}>
              <span className="person">
                {memberName(member)}
                {isYou && <span className="hint"> (you)</span>}
              </span>
              {isOwner ? (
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
              {isOwner && !isYou && (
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

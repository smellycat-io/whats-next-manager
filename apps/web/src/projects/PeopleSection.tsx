import type { ProjectMember, ProjectRole } from "life-dashboard-shared-types";
import { joinTargetLabel, memberName } from "life-dashboard-task-rules";
import { useState } from "react";
import { ConfirmButton } from "./ConfirmButton";
import { DESK_LIMIT, type LimitChoice, type LimitKind, LimitPicker, PROJECT_LIMIT, limitSummary } from "./LimitPicker";
import { ROLE_LABELS, type RoleChoice, roleChangeSummary, rolesGivenBy } from "./members";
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
  /** On a Workspace, its Projects: each person but an owner can be limited to some of them. */
  projects?: LimitChoice[];
  /** On a Workspace, its desks and its Projects': likewise (DESKS.md). */
  desks?: LimitChoice[];
}

/** Which limit is being changed, for whom, and to what. */
interface Limiting {
  userId: string;
  kind: LimitKind;
  ids: string[] | null;
}

/**
 * Everyone on a shared Project or Workspace and their roles. On a Project,
 * a Workspace member can be given a role of their own there, higher or
 * lower, or no access, and put back on their Workspace role
 * (PERMISSIONS.md). Managers never change or remove owners. A role change
 * waits for a confirm that says what it means. Leaving is under Sharing.
 */
export function PeopleSection({ people, currentUserId, callerRole, canManage, scopeKind, projects, desks }: PeopleSectionProps) {
  const choices = rolesGivenBy(callerRole);
  const [pending, setPending] = useState<{ userId: string; choice: RoleChoice } | null>(null);
  const [limiting, setLimiting] = useState<Limiting | null>(null);

  async function saveLimit() {
    if (!limiting) return;
    await (limiting.kind === DESK_LIMIT ? people.limitDesks : people.limitProjects)(limiting.userId, limiting.ids);
    setLimiting(null);
  }

  function confirm(userId: string, choice: RoleChoice) {
    setPending(null);
    if (choice === "workspace") void people.remove(userId);
    else void people.changeRole(userId, choice);
  }
  return (
    <section className="panel-section" aria-label="People">
      <Heading level={3}>People</Heading>
      {people.requests.length > 0 && (
        <section className="might-fit" aria-label="Asking to join">
          <p className="might-fit-title">Asking to join</p>
          {people.requests.map((request) => (
            <div key={`${request.userId}:${request.target.kind}:${request.target.id}`} className="might-fit-row">
              <span>
                {request.name} asks to join {joinTargetLabel(request.target)}
              </span>
              <span className="request-actions">
                <button type="button" className="outline-button small" onClick={() => void people.decide(request, true)}>
                  Approve
                </button>
                <button type="button" className="quiet" onClick={() => void people.decide(request, false)}>
                  Decline
                </button>
              </span>
            </div>
          ))}
        </section>
      )}
      <ul className="people">
        {people.members.map((member: ProjectMember) => {
          const isYou = member.userId === currentUserId;
          const throughWorkspace = member.via !== scopeKind;
          const workspaceRole = throughWorkspace ? (member.role as ProjectRole) : member.workspaceRole;
          const manageable = canManage && (callerRole === "owner" || member.role !== "owner");
          const current: RoleChoice = throughWorkspace ? "workspace" : member.role;
          const asking = pending?.userId === member.userId ? pending : null;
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
                  value={asking?.choice ?? current}
                  onChange={(event) => {
                    const choice = event.target.value as RoleChoice;
                    setPending(choice === current ? null : { userId: member.userId, choice });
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
              {asking && (
                <span className="confirm role-confirm" role="alert">
                  <span className="hint">{roleChangeSummary(isYou ? null : memberName(member), asking.choice, workspaceRole)}</span>
                  <button type="button" onClick={() => confirm(member.userId, asking.choice)}>
                    Change role
                  </button>
                  <button type="button" className="quiet" onClick={() => setPending(null)}>
                    Keep
                  </button>
                </span>
              )}
              {manageable && !isYou && !workspaceRole && (
                <ConfirmButton confirmLabel="Remove" onConfirm={() => void people.remove(member.userId)}>
                  Remove
                </ConfirmButton>
              )}
              {member.role !== "owner" &&
                [
                  { kind: PROJECT_LIMIT, choices: projects, ids: member.projectIds },
                  { kind: DESK_LIMIT, choices: desks, ids: member.deskIds },
                ].map(({ kind, choices: limitChoices, ids }) =>
                  limitChoices && limitChoices.length > 0 ? (
                    <div className="person-limits" key={kind.plural}>
                      {limiting?.userId === member.userId && limiting.kind === kind ? (
                        <>
                          <LimitPicker
                            kind={kind}
                            choices={limitChoices}
                            value={limiting.ids}
                            onChange={(value) => setLimiting({ ...limiting, ids: value })}
                            label={`Which ${kind.plural} ${isYou ? "you get" : `${memberName(member)} gets`}`}
                          />
                          <button type="button" onClick={() => void saveLimit()}>
                            Save
                          </button>
                          <button type="button" className="quiet" onClick={() => setLimiting(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="hint">{limitSummary(kind, limitChoices, ids)}</span>
                          {manageable && (
                            <button type="button" className="quiet" aria-label={`Change ${memberName(member)}'s ${kind.plural}`} onClick={() => setLimiting({ userId: member.userId, kind, ids: ids ?? null })}>
                              Change
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  ) : null,
                )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

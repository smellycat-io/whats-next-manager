import type { ProjectMember, ProjectRole } from "life-dashboard-shared-types";
import { memberName } from "life-dashboard-task-rules";
import { useState } from "react";
import { ConfirmButton } from "./ConfirmButton";
import { type ProjectChoice, ProjectPicker, projectsSummary } from "./ProjectPicker";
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
  projects?: ProjectChoice[];
}

/**
 * Everyone on a shared Project or Workspace and their roles. On a Project,
 * a Workspace member can be given a role of their own there, higher or
 * lower, or no access, and put back on their Workspace role
 * (PERMISSIONS.md). Managers never change or remove owners. A role change
 * waits for a confirm that says what it means. Leaving is under Sharing.
 */
export function PeopleSection({ people, currentUserId, callerRole, canManage, scopeKind, projects }: PeopleSectionProps) {
  const choices = rolesGivenBy(callerRole);
  const [pending, setPending] = useState<{ userId: string; choice: RoleChoice } | null>(null);
  const [limiting, setLimiting] = useState<{ userId: string; projectIds: string[] | null } | null>(null);

  async function saveProjects() {
    if (!limiting) return;
    await people.limitProjects(limiting.userId, limiting.projectIds);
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
              {projects && projects.length > 0 && member.role !== "owner" && (
                <div className="person-projects">
                  {limiting?.userId === member.userId ? (
                    <>
                      <ProjectPicker projects={projects} value={limiting.projectIds} onChange={(projectIds) => setLimiting({ userId: member.userId, projectIds })} label={`Which Projects ${isYou ? "you get" : `${memberName(member)} gets`}`} />
                      <button type="button" onClick={() => void saveProjects()}>
                        Save
                      </button>
                      <button type="button" className="quiet" onClick={() => setLimiting(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="hint">{projectsSummary(projects, member.projectIds)}</span>
                      {manageable && (
                        <button type="button" className="quiet" onClick={() => setLimiting({ userId: member.userId, projectIds: member.projectIds ?? null })}>
                          Change
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

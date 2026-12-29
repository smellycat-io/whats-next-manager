import { useEffect, useState } from "react";
import type { JoinTarget, MyWorkspaceAccess, ProjectRole } from "life-dashboard-shared-types";
import { deskSpacesOfPage, joinTargetLabel, roleAllows, type TaskDirectory } from "life-dashboard-task-rules";
import { api } from "../api";
import { useDesksOf } from "../desks/useDesksOf";
import { messageOf } from "../errors";
import { Heading } from "../layout/Heading";
import { ROLE_HINTS, ROLE_LABELS } from "../projects/members";

export const PROFILE_HASH = "#profile";

/**
 * Your profile (PERMISSIONS.md, Profiles): for each Workspace and shared
 * Project you're on, your role and what it allows, your limits, and the
 * Projects and desks you can ask to join.
 */
export function ProfilePage({ directory }: { directory: TaskDirectory }) {
  const workspaces = directory.workspacesByName();
  const projects = directory.projectsByName().filter((project) => project.shared && !project.workspaceId && project.role);
  return (
    <section className="account profile" aria-label="Profile">
      <Heading level={1}>Profile</Heading>
      <p>What you can do in each shared space, and anything you can ask to join.</p>
      {workspaces.length === 0 && projects.length === 0 && <p className="empty">You aren't in any Workspaces or shared Projects yet.</p>}
      {workspaces.map((workspace) => (
        <WorkspaceAccess key={workspace.id} workspaceId={workspace.id} name={workspace.name} directory={directory} />
      ))}
      {projects.map((project) => (
        <article key={project.id} className="dash-card profile-space" aria-labelledby={`profile-${project.id}`}>
          <Heading level={2} id={`profile-${project.id}`}>
            {project.name} <span className="hint">Project</span>
          </Heading>
          <RoleAllows role={project.role!} />
        </article>
      ))}
    </section>
  );
}

/** A Workspace on the profile: role, what it allows, limits, and asking to join. */
function WorkspaceAccess({ workspaceId, name, directory }: { workspaceId: string; name: string; directory: TaskDirectory }) {
  const [access, setAccess] = useState<MyWorkspaceAccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The desks they see are the ones they're on.
  const desks = useDesksOf(deskSpacesOfPage({ kind: "workspace", id: workspaceId }, directory));

  useEffect(() => {
    let current = true;
    api.myWorkspaceAccess(workspaceId).then(
      (loaded) => current && setAccess(loaded),
      (loadError) => current && setError(`Couldn't load your access: ${messageOf(loadError)}`),
    );
    return () => {
      current = false;
    };
  }, [workspaceId]);

  async function ask(target: JoinTarget) {
    try {
      setAccess(await api.askToJoin(workspaceId, target));
      setError(null);
    } catch (askError) {
      setError(`Couldn't ask: ${messageOf(askError)}`);
    }
  }

  const names = (ids: string[], nameOf: (id: string) => string | undefined) => ids.map(nameOf).filter(Boolean).join(", ") || "none yet";
  return (
    <article className="dash-card profile-space" aria-labelledby={`profile-${workspaceId}`}>
      <Heading level={2} id={`profile-${workspaceId}`}>
        {name} <span className="hint">Workspace</span>
      </Heading>
      {error && <p className="status error">{error}</p>}
      {access && (
        <>
          <RoleAllows role={access.role} />
          <dl className="profile-limits">
            <dt>Projects</dt>
            <dd>{access.projectIds === null ? "All of them" : `Only ${names(access.projectIds, (id) => directory.project(id)?.name)}`}</dd>
            <dt>Desks</dt>
            <dd>{access.deskIds === null ? "All of them" : `Only ${names(access.deskIds, (id) => desks.find((desk) => desk.id === id)?.name)}`}</dd>
          </dl>
          {(access.joinable.length > 0 || access.requested.length > 0) && (
            <section className="might-fit" aria-label={`Ask to join in ${name}`}>
              <Heading level={3}>You can ask to join</Heading>
              {access.joinable.map((target) => (
                <div key={`${target.kind}:${target.id}`} className="might-fit-row">
                  <span>{joinTargetLabel(target)}</span>
                  <button type="button" className="outline-button small" onClick={() => void ask(target)}>
                    Ask to join
                  </button>
                </div>
              ))}
              {access.requested.map((target) => (
                <div key={`${target.kind}:${target.id}`} className="might-fit-row">
                  <span>{joinTargetLabel(target)}</span>
                  <span className="muted-text">Asked · waiting for an owner or Manager</span>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </article>
  );
}

/** A role, what it's for, and what it allows in each section. */
function RoleAllows({ role }: { role: ProjectRole }) {
  return (
    <>
      <p>
        <strong>{ROLE_LABELS[role]}</strong>: {ROLE_HINTS[role]}.
      </p>
      <dl className="profile-allows">
        {roleAllows(role).map(({ section, label, level, words }) => (
          <div key={section} className={level === "none" ? "muted-text" : undefined}>
            <dt>{label}</dt>
            <dd>{words}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

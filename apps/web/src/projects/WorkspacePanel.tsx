import { can } from "life-dashboard-shared-types";
import { useState } from "react";
import type { Workspace } from "life-dashboard-shared-types";
import { useDesksOf } from "life-dashboard-app-hooks";
import { api } from "../api";
import { type TaskDirectory, deskChoices, deskSpacesOfPage } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { hashFor } from "../tasks/filter";
import { ConfirmButton } from "./ConfirmButton";
import { InviteByEmail } from "./InviteByEmail";
import { InviteLinks } from "./InviteLinks";
import { ChangeKindSection, type KindChoice } from "./ChangeKindSection";
import { FiledUnderField } from "./FiledUnderField";
import { NameField } from "./NameField";
import { PeopleSection } from "./PeopleSection";
import { usePeople } from "./usePeople";
import { Heading } from "../layout/Heading";

interface WorkspacePanelProps {
  workspace: Workspace;
  directory: TaskDirectory;
  currentUserId: string | null;
  /** Shows a saved rename. */
  onSaved: (workspace: Workspace) => void;
  /** Reloads everything after people changed, or the user left or deleted it. */
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/**
 * A Workspace's settings panel (COLLABORATION.md): its name, Projects,
 * people and invite links, and leaving or deleting it. Its people reach
 * every Project in it with their Workspace role.
 */
export function WorkspacePanel({ workspace, directory, currentUserId, onSaved, onChanged, onClose }: WorkspacePanelProps) {
  const isOwner = workspace.role === "owner";
  // Owners and Managers manage people (PERMISSIONS.md).
  const canManage = can(workspace.role, "people", "edit");
  const people = usePeople({ kind: "workspace", id: workspace.id }, canManage, onChanged);
  const [error, setError] = useState<string | null>(null);
  const projects = directory.projectsInWorkspace(workspace.id);
  // Its desks and its Projects', for limiting people to some (DESKS.md).
  const desks = deskChoices(useDesksOf(api, deskSpacesOfPage({ kind: "workspace", id: workspace.id }, directory)), directory);

  async function act(action: () => Promise<unknown>, failure: string): Promise<boolean> {
    try {
      await action();
      setError(null);
      return true;
    } catch (actionError) {
      setError(`${failure}: ${messageOf(actionError)}`);
      return false;
    }
  }

  async function rename(name: string) {
    await act(async () => onSaved(await api.renameWorkspace(workspace.id, name)), "Couldn't rename it");
  }

  /** Changing its kind (SPACES.md): runs the change, then opens what it became. */
  async function changeKind(change: () => Promise<{ id: string }>, kind: "project" | "area", failure: string) {
    let made: { id: string } | undefined;
    if (await act(async () => (made = await change()), failure)) {
      await onChanged();
      onClose();
      window.location.hash = hashFor({ kind, id: made!.id });
    }
  }
  const othersOnIt = people.members.some((member) => member.userId !== currentUserId);
  const archived = "#general is saved as a read-only transcript in its Documents, and each private chat only in the Home Documents of the people in it.";
  const kindChoices: KindChoice[] = !isOwner
    ? []
    : [
        ...(projects.length === 0
          ? [
              {
                label: "Make it a Project",
                confirmLabel: `Make ${workspace.name} a Project`,
                hint: `It becomes a shared Project called ${workspace.name}, with the same people and roles, and keeps its documents, tracker and manager chats. A Project has no Chat, so ${archived}`,
                onConfirm: () => void changeKind(() => api.makeWorkspaceAProject(workspace.id), "project", "Couldn't make it a Project"),
              },
            ]
          : []),
        {
          label: "Make it an Area",
          confirmLabel: othersOnIt ? `Remove everyone and make ${workspace.name} an Area` : `Make ${workspace.name} an Area`,
          hint: `It becomes one of your Areas, private to you, keeping its documents and manager chats. ${archived.replace("its Documents", "the Area's Documents")} Its tracker is saved there as spreadsheets.${projects.length ? " Its Projects stay shared, now filed under the Area, and you stay on each." : ""}${othersOnIt ? " Areas are personal, so everyone else leaves the Workspace and loses what it gave them." : ""}`,
          onConfirm: () => void changeKind(() => api.makeWorkspaceAnArea(workspace.id), "area", "Couldn't make it an Area"),
        },
      ];

  /** Leaving or deleting ends on the user's own to-dos, since the Workspace is gone from their view. */
  async function goAway(action: () => Promise<unknown>, failure: string) {
    if (await act(action, failure)) {
      window.location.hash = hashFor({ kind: "all" });
      await onChanged();
      onClose();
    }
  }

  return (
    <aside className="task-panel project-panel" aria-label="Workspace settings">
      <header>
        <Heading level={2}>
          {workspace.name}
          <span className="shared-badge">Workspace</span>
        </Heading>
        <button type="button" className="quiet" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {(error || people.error) && <p className="status error">{error ?? people.error}</p>}
      <section className="panel-section" aria-label="Details">
        <NameField name={workspace.name} onSave={(name) => void rename(name)} disabled={!isOwner} disabledReason="Only the Workspace's owners can rename it" />
        <p className="hint">Everyone in a Workspace reaches all its Projects with their Workspace role.</p>
        <FiledUnderField what="Workspace" areaIds={workspace.areaIds} directory={directory} shared onChange={(areaIds) => void act(async () => onSaved(await api.fileWorkspace(workspace.id, areaIds)), "Couldn't file it")} />
      </section>
      <section className="panel-section" aria-label="Projects">
        <Heading level={3}>Projects</Heading>
        {projects.length === 0 && <p className="hint">None yet. Add one with the + beside Projects, and choose this Workspace.</p>}
        <ul className="invite-links">
          {projects.map((project) => (
            <li key={project.id}>
              <a href={hashFor({ kind: "project", id: project.id })}>{project.name}</a>
            </li>
          ))}
        </ul>
      </section>
      <PeopleSection people={people} currentUserId={currentUserId} callerRole={workspace.role} canManage={canManage} scopeKind="workspace" projects={projects} desks={desks} />
      <ChangeKindSection choices={kindChoices} busy={false} />
      {canManage && <InviteByEmail people={people} callerRole={workspace.role} projects={projects} desks={desks} />}
      {canManage && <InviteLinks people={people} />}
      <section className="panel-section" aria-label="Leaving">
        {currentUserId && (
          <ConfirmButton confirmLabel="Leave for good" onConfirm={() => void goAway(() => api.removeMember({ kind: "workspace", id: workspace.id }, currentUserId), "Couldn't leave")}>
            Leave this Workspace
          </ConfirmButton>
        )}
        {isOwner && (
          <ConfirmButton
            disabled={projects.length > 0}
            confirmLabel="Delete for good"
            onConfirm={() => void goAway(() => api.deleteWorkspace(workspace.id), "Couldn't delete it")}
          >
            Delete this Workspace
          </ConfirmButton>
        )}
        {isOwner && projects.length > 0 && <p className="hint">A Workspace can be deleted once it has no Projects.</p>}
      </section>
    </aside>
  );
}

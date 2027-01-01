import { can } from "life-dashboard-shared-types";
import { useState } from "react";
import type { Project, ProjectUpdate } from "life-dashboard-shared-types";
import { api } from "../api";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { hashFor } from "../tasks/filter";
import { ChangeKindSection, type KindChoice } from "./ChangeKindSection";
import { ConfirmButton } from "./ConfirmButton";
import { InviteByEmail } from "./InviteByEmail";
import { InviteLinks } from "./InviteLinks";
import { PeopleSection } from "./PeopleSection";
import { ProjectDetails } from "./ProjectDetails";
import { SharedSettings } from "./SharedSettings";
import { SharingSection } from "./SharingSection";
import { usePeople } from "./usePeople";
import { Heading } from "../layout/Heading";

interface ProjectPanelProps {
  project: Project;
  directory: TaskDirectory;
  currentUserId: string | null;
  /** Shows a saved change to this project. */
  onSaved: (project: Project) => void;
  /** Reloads everything after its tasks or people changed, or the user left it. */
  onMoved: () => Promise<void>;
  onClose: () => void;
}

/** A project's settings panel: details for every project, and sharing, settings and people for shared ones. */
export function ProjectPanel({ project, directory, currentUserId, onSaved, onMoved, onClose }: ProjectPanelProps) {
  const isOwner = project.role === "owner";
  // Owners and Managers manage people (PERMISSIONS.md).
  const canManage = can(project.role, "people", "edit");
  const people = usePeople(project.shared ? { kind: "project", id: project.id } : null, canManage, onMoved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: () => Promise<unknown>, failure: string, after: (result: unknown) => Promise<void> | void) {
    setBusy(true);
    try {
      await after(await action());
      setError(null);
    } catch (actionError) {
      setError(`${failure}: ${messageOf(actionError)}`);
    } finally {
      setBusy(false);
    }
  }

  const save = (fields: ProjectUpdate) => void act(() => api.updateProject(project.id, fields), "Couldn't save", (saved) => onSaved(saved as Project));
  const move = (action: () => Promise<unknown>, failure: string) => void act(action, failure, onMoved);

  async function remove() {
    setBusy(true);
    try {
      await api.deleteProject(project.id);
      window.location.hash = hashFor({ kind: "all" });
      await onMoved();
      onClose();
    } catch (deleteError) {
      setError(`Couldn't delete it: ${messageOf(deleteError)}`);
      setBusy(false);
    }
  }

  // Changing its kind (SPACES.md): the owner of a project in no Workspace can.
  const othersOnIt = people.members.some((member) => member.userId !== currentUserId);
  const openAfter = (kind: "workspace" | "area") => async (made: unknown) => {
    await onMoved();
    onClose();
    window.location.hash = hashFor({ kind, id: (made as { id: string }).id });
  };
  const kindChoices: KindChoice[] =
    project.workspaceId || (project.shared && !isOwner)
      ? []
      : [
          {
            label: "Make it a Workspace",
            confirmLabel: `Make ${project.name} a Workspace`,
            hint: `A Workspace called ${project.name} is made with you as its owner. This project moves into it as its first Project, with its tasks, documents and manager chats${project.shared ? ", and everyone on it joins the Workspace with the role they have here" : ""}.${project.areaIds.length ? " It leaves its Area: a Workspace isn't filed under one." : ""}`,
            onConfirm: () => void act(() => api.makeProjectAWorkspace(project.id), "Couldn't make it a Workspace", openAfter("workspace")),
          },
          {
            label: "Make it an Area",
            confirmLabel: othersOnIt ? `Remove everyone and make ${project.name} an Area` : `Make ${project.name} an Area`,
            hint: `It becomes one of your Areas, private to you. Its tasks become the Area's own, and its documents and manager chats move to it.${project.shared ? " Its tracker is saved as spreadsheets in the Area's Documents." : ""}${othersOnIt ? " Areas are personal, so everyone else on it loses access." : ""}`,
            onConfirm: () => void act(() => api.makeProjectAnArea(project.id), "Couldn't make it an Area", openAfter("area")),
          },
        ];

  async function leave() {
    if (currentUserId && (await people.remove(currentUserId))) onClose();
  }

  return (
    <aside className="task-panel project-panel" aria-label="Project settings">
      <header>
        <Heading level={2}>
          {project.name}
          {project.shared && <span className="shared-badge">Shared</span>}
        </Heading>
        <button type="button" className="quiet" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {(error || people.error) && <p className="status error">{error ?? people.error}</p>}
      <ProjectDetails project={project} directory={directory} onSave={save} />
      <SharingSection
        project={project}
        othersOnIt={people.members.some((member) => member.userId !== currentUserId)}
        onItDirectly={people.members.length === 0 || people.members.some((member) => member.userId === currentUserId && member.via === "project")}
        busy={busy}
        workspaces={directory.workspacesToAddTo()}
        onShare={(workspaceId) => move(() => api.shareProject(project.id, workspaceId), "Couldn't share it")}
        onLeave={() => void leave()}
        onMakePersonal={() => move(() => api.unshareProject(project.id), "Couldn't make it personal")}
      />
      {project.shared && project.settings && (
        <>
          <SharedSettings settings={project.settings} members={people.members} editable={isOwner} inWorkspace={project.workspaceId !== null} onSave={save} />
          <PeopleSection people={people} currentUserId={currentUserId} callerRole={project.role} canManage={canManage} scopeKind="project" />
          {canManage && <InviteByEmail people={people} callerRole={project.role} />}
          {canManage && <InviteLinks people={people} />}
        </>
      )}
      <ChangeKindSection choices={kindChoices} busy={busy} />
      {(!project.shared || isOwner) && (
        <section className="panel-section" aria-label="Deleting">
          <ConfirmButton disabled={busy} confirmLabel="Delete it and its tasks" onConfirm={() => void remove()}>
            Delete this project
          </ConfirmButton>
          <p className="hint">
            {project.shared ? "Its tasks go for everyone on it." : "Its tasks go too."} A project with contracts or logged time can't be
            deleted.
          </p>
        </section>
      )}
    </aside>
  );
}

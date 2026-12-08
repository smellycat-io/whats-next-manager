import { useState } from "react";
import type { Project, ProjectUpdate } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import type { TaskDirectory } from "../tasks/directory";
import { InviteLinks } from "./InviteLinks";
import { PeopleSection } from "./PeopleSection";
import { ProjectDetails } from "./ProjectDetails";
import { SharedSettings } from "./SharedSettings";
import { SharingSection } from "./SharingSection";
import { useProjectPeople } from "./useProjectPeople";

interface ProjectPanelProps {
  project: Project;
  directory: TaskDirectory;
  currentUserId: string | null;
  /** Shows a saved change to this project. */
  onSaved: (project: Project) => void;
  /** Reloads everything after its tasks moved, or the user left it. */
  onMoved: () => Promise<void>;
  onClose: () => void;
}

/** A project's settings panel: details for every project, and sharing, settings and people for shared ones. */
export function ProjectPanel({ project, directory, currentUserId, onSaved, onMoved, onClose }: ProjectPanelProps) {
  const people = useProjectPeople(project);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOwner = project.role === "owner";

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

  async function leave() {
    if (currentUserId && (await people.remove(currentUserId))) {
      await onMoved();
      onClose();
    }
  }

  return (
    <aside className="task-panel project-panel" aria-label="Project settings">
      <header>
        <h2>
          {project.name}
          {project.shared && <span className="shared-badge">Shared</span>}
        </h2>
        <button type="button" className="quiet" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {(error || people.error) && <p className="status error">{error ?? people.error}</p>}
      <ProjectDetails project={project} directory={directory} onSave={save} />
      <SharingSection
        project={project}
        othersOnIt={people.members.some((member) => member.userId !== currentUserId)}
        busy={busy}
        onShare={() => move(() => api.shareProject(project.id), "Couldn't share it")}
        onLeave={() => void leave()}
        onMakePersonal={() => move(() => api.unshareProject(project.id), "Couldn't make it personal")}
      />
      {project.shared && project.settings && (
        <>
          <SharedSettings settings={project.settings} members={people.members} editable={isOwner} onSave={save} />
          <PeopleSection people={people} currentUserId={currentUserId} isOwner={isOwner} />
          {isOwner && <InviteLinks people={people} />}
        </>
      )}
    </aside>
  );
}

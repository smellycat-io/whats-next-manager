import { useState, type FormEvent } from "react";
import type { Project, ProjectInput, Workspace } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { hashFor } from "./filter";

interface AddProjectToWorkspaceProps {
  workspace: Workspace;
  directory: TaskDirectory;
  createProject: (fields: ProjectInput) => Promise<Project | null>;
  /** Reloads the projects once one has moved in. */
  onMoved: () => void;
  onClose: () => void;
}

/**
 * A Workspace dashboard's Add project (in its Projects header), in two
 * parts: Create a project in it, or Add an existing project of yours
 * that's in no Workspace yet (a personal one is shared as it moves in).
 */
export function AddProjectToWorkspace({ workspace, directory, createProject, onMoved, onClose }: AddProjectToWorkspaceProps) {
  const [name, setName] = useState("");
  const [movingId, setMovingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Yours to move: personal projects, and shared ones you own outside any Workspace.
  const movable = directory.projectsByName().filter((project) => !project.workspaceId && (!project.shared || project.role === "owner"));

  async function create(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    const created = await createProject({ name: trimmed, areaIds: [], shared: true, workspaceId: workspace.id });
    setBusy(false);
    if (created) window.location.hash = hashFor({ kind: "project", id: created.id });
  }

  async function moveIn() {
    const project = directory.project(movingId);
    if (!project) return;
    setBusy(true);
    setError(null);
    try {
      if (project.shared) await api.moveProjectIntoWorkspace(project.id, workspace.id);
      else await api.shareProject(project.id, workspace.id);
      setMovingId("");
      onClose();
      onMoved();
    } catch (moveError) {
      setError(`Couldn't add it: ${messageOf(moveError)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="add-project">
      <section className="add-project-part" aria-labelledby="add-project-new">
        <Heading level={3} id="add-project-new">
          Create a project
        </Heading>
        <form onSubmit={create} aria-label={`New project in ${workspace.name}`}>
          <input autoFocus aria-label="New project name" placeholder="New project name" value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" disabled={busy || !name.trim()}>
            Create
          </button>
        </form>
      </section>
      <section className="add-project-part" aria-labelledby="add-project-existing">
        <Heading level={3} id="add-project-existing">
          Add an existing project
        </Heading>
        {movable.length > 0 ? (
          <>
            <p className="hint">Your projects that aren't in a Workspace yet. A personal one is shared with {workspace.name}'s people as it moves in.</p>
            <div className="add-project-move">
              <select aria-label="Existing project to add" value={movingId} onChange={(event) => setMovingId(event.target.value)}>
                <option value="">Choose a project…</option>
                {movable.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                    {project.shared ? "" : " (will be shared)"}
                  </option>
                ))}
              </select>
              <button type="button" disabled={busy || !movingId} onClick={() => void moveIn()}>
                Add
              </button>
            </div>
          </>
        ) : (
          <p className="hint">None to add: your other projects are already in a Workspace.</p>
        )}
      </section>
      {error && <p className="status error">{error}</p>}
      <button type="button" className="quiet" onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

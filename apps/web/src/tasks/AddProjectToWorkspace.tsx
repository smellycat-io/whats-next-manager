import { useState, type FormEvent } from "react";
import type { Project, ProjectInput, Workspace } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";
import { hashFor } from "./filter";

interface AddProjectToWorkspaceProps {
  workspace: Workspace;
  directory: TaskDirectory;
  createProject: (fields: ProjectInput) => Promise<Project | null>;
  /** Reloads the projects once one has moved in. */
  onMoved: () => void;
}

/**
 * A Workspace page's "+ Add project": start a new Project in it, or move in
 * one of your own that's in no Workspace yet (a personal one is shared as
 * it moves).
 */
export function AddProjectToWorkspace({ workspace, directory, createProject, onMoved }: AddProjectToWorkspaceProps) {
  const [open, setOpen] = useState(false);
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
      setOpen(false);
      onMoved();
    } catch (moveError) {
      setError(`Couldn't move it in: ${messageOf(moveError)}`);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="add-task-toggle" onClick={() => setOpen(true)}>
        + Add project
      </button>
    );
  }
  return (
    <div className="add-project">
      <form onSubmit={create} aria-label={`New project in ${workspace.name}`}>
        <input autoFocus aria-label="New project name" placeholder="New project name" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" disabled={busy || !name.trim()}>
          Create
        </button>
      </form>
      {movable.length > 0 && (
        <div className="add-project-move">
          <select aria-label="Move in a project" value={movingId} onChange={(event) => setMovingId(event.target.value)}>
            <option value="">Or move in one of yours…</option>
            {movable.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.shared ? "" : " (will be shared)"}
              </option>
            ))}
          </select>
          <button type="button" disabled={busy || !movingId} onClick={() => void moveIn()}>
            Move in
          </button>
        </div>
      )}
      {error && <p className="status error">{error}</p>}
      <button type="button" className="quiet" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}

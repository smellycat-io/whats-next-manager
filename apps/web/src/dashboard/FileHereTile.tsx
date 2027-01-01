import { useState } from "react";
import type { Area, Project, Workspace } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";

interface FileHereTileProps {
  area: Area;
  directory: TaskDirectory;
  onProjectFiled: (project: Project) => void;
  onWorkspaceFiled: (workspace: Workspace) => void;
}

/**
 * An Area dashboard's dashed "File a project or Workspace here" tile
 * (AREAS.md, Dashboard): picks one of the person's projects or Workspaces
 * not filed here yet and files it, as its settings' Filed under would.
 */
export function FileHereTile({ area, directory, onProjectFiled, onWorkspaceFiled }: FileHereTileProps) {
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const elsewhere = (areaIds: string[]) => areaIds[0] !== area.id;
  const workspaces = directory.workspacesByName().filter((workspace) => elsewhere(workspace.areaIds));
  // A Project already here through its Workspace isn't offered again.
  const projects = directory.projectsByName().filter((project) => elsewhere(project.areaIds) && elsewhere(directory.workspace(project.workspaceId ?? "")?.areaIds ?? []));

  async function file(choice: string) {
    const [kind, id] = choice.split(":");
    setError(null);
    try {
      if (kind === "workspace") onWorkspaceFiled(await api.fileWorkspace(id, [area.id]));
      else onProjectFiled(await api.updateProject(id, { areaIds: [area.id] }));
      setPicking(false);
    } catch (fileError) {
      setError(`Couldn't file it: ${messageOf(fileError)}`);
    }
  }

  if (!picking) {
    return (
      <button type="button" className="file-here-tile" onClick={() => setPicking(true)}>
        File a project or Workspace here
      </button>
    );
  }
  return (
    <div className="file-here-tile picking">
      <select autoFocus aria-label={`File under ${area.name}`} defaultValue="" onChange={(event) => event.target.value && void file(event.target.value)}>
        <option value="">Choose one to file under {area.name}…</option>
        {workspaces.length > 0 && (
          <optgroup label="Workspaces">
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={`workspace:${workspace.id}`}>
                {workspace.name}
              </option>
            ))}
          </optgroup>
        )}
        {projects.length > 0 && (
          <optgroup label="Projects">
            {projects.map((project) => (
              <option key={project.id} value={`project:${project.id}`}>
                {project.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <button type="button" className="link-button" onClick={() => setPicking(false)}>
        Cancel
      </button>
      {error && <p className="status error">{error}</p>}
    </div>
  );
}

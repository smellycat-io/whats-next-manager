import { useState } from "react";
import type { Area, Project } from "life-dashboard-shared-types";
import { type TaskDirectory, mayFileUnderArea } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";

interface FileHereTileProps {
  area: Area;
  directory: TaskDirectory;
  onProjectFiled: (project: Project) => void;
}

/**
 * An Area dashboard's dashed "File a project here" tile (AREAS.md,
 * Dashboard): picks one of the person's projects in no Workspace, not filed
 * here yet, and files it, as its settings' Filed under would.
 */
export function FileHereTile({ area, directory, onProjectFiled }: FileHereTileProps) {
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projects = directory.projectsByName().filter((project) => mayFileUnderArea(project) && project.areaIds[0] !== area.id);

  async function file(projectId: string) {
    setError(null);
    try {
      onProjectFiled(await api.updateProject(projectId, { areaIds: [area.id] }));
      setPicking(false);
    } catch (fileError) {
      setError(`Couldn't file it: ${messageOf(fileError)}`);
    }
  }

  if (!picking) {
    return (
      <button type="button" className="file-here-tile" onClick={() => setPicking(true)}>
        File a project here
      </button>
    );
  }
  return (
    <div className="file-here-tile picking">
      <select autoFocus aria-label={`File under ${area.name}`} defaultValue="" onChange={(event) => event.target.value && void file(event.target.value)}>
        <option value="">Choose one to file under {area.name}…</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      <button type="button" className="link-button" onClick={() => setPicking(false)}>
        Cancel
      </button>
      {error && <p className="status error">{error}</p>}
    </div>
  );
}

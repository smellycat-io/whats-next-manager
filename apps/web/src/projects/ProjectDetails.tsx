import { useEffect, useState } from "react";
import type { Project, ProjectUpdate } from "life-dashboard-shared-types";
import type { TaskDirectory } from "../tasks/directory";

interface ProjectDetailsProps {
  project: Project;
  directory: TaskDirectory;
  onSave: (fields: ProjectUpdate) => void;
}

/** A project's name and the Areas it's filed under; on a shared Project, those Areas are the user's own. */
export function ProjectDetails({ project, directory, onSave }: ProjectDetailsProps) {
  const [name, setName] = useState(project.name);
  useEffect(() => setName(project.name), [project.name]);
  const canRename = !project.shared || project.role === "owner";

  function saveName() {
    const trimmed = name.trim();
    if (trimmed && trimmed !== project.name) onSave({ name: trimmed });
    else setName(project.name);
  }

  function toggleArea(areaId: string, on: boolean) {
    onSave({ areaIds: on ? [...project.areaIds, areaId] : project.areaIds.filter((id) => id !== areaId) });
  }

  const areas = directory.areasByName();
  return (
    <section className="panel-section" aria-label="Details">
      <label className="field">
        Name
        <input
          value={name}
          disabled={!canRename}
          title={canRename ? undefined : "Only the project's owners can rename it"}
          onChange={(event) => setName(event.target.value)}
          onBlur={saveName}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
      </label>
      <fieldset className="field">
        <legend>{project.shared ? "Your Areas for it" : "Areas"}</legend>
        {project.shared && <p className="hint">Only you see these. They place its tasks on your own ladder.</p>}
        {areas.length === 0 && <p className="hint">You have no Areas yet.</p>}
        {areas.map((area) => (
          <label key={area.id} className="check">
            <input type="checkbox" checked={project.areaIds.includes(area.id)} onChange={(event) => toggleArea(area.id, event.target.checked)} />
            {area.name}
          </label>
        ))}
      </fieldset>
    </section>
  );
}

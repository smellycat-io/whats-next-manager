import type { Project, ProjectUpdate } from "life-dashboard-shared-types";
import { type TaskDirectory, mayFileUnderArea } from "life-dashboard-task-rules";
import { FiledUnderField } from "./FiledUnderField";
import { NameField } from "./NameField";

interface ProjectDetailsProps {
  project: Project;
  directory: TaskDirectory;
  onSave: (fields: ProjectUpdate) => void;
}

/** A project's name and the Area it's filed under; on a shared Project, that filing is the user's own. A Workspace's Project is never filed (AREAS.md, Filing). */
export function ProjectDetails({ project, directory, onSave }: ProjectDetailsProps) {
  const canRename = !project.shared || project.role === "owner";
  return (
    <section className="panel-section" aria-label="Details">
      <NameField
        name={project.name}
        onSave={(name) => onSave({ name })}
        disabled={!canRename}
        disabledReason="Only the project's owners can rename it"
      />
      {mayFileUnderArea(project) && <FiledUnderField areaIds={project.areaIds} directory={directory} shared={project.shared} onChange={(areaIds) => onSave({ areaIds })} />}
    </section>
  );
}

import { useState, type FormEvent } from "react";
import type { Project, ProjectInput } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { NewFormActions } from "./NewAreaForm";

interface NewProjectFormProps {
  directory: TaskDirectory;
  onCreate: (fields: ProjectInput) => Promise<Project | null>;
  /** Called with the new project once saved, or with nothing on Cancel. */
  onDone: (project?: Project) => void;
}

/**
 * The sidebar's small form for a new project: a name, optionally the Area
 * it lives in, and whether it's shared, either on its own or in one of the
 * user's Workspaces (which shares it with the Workspace).
 */
export function NewProjectForm({ directory, onCreate, onDone }: NewProjectFormProps) {
  const [name, setName] = useState("");
  const [areaId, setAreaId] = useState("");
  const [shared, setShared] = useState(false);
  const [workspaceId, setWorkspaceId] = useState("");
  const workspaces = directory.workspacesToAddTo();
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    const created = await onCreate({ name: trimmed, areaIds: areaId ? [areaId] : [], shared, workspaceId: workspaceId || undefined });
    setSaving(false);
    if (created) onDone(created);
  }

  return (
    <form className="nav-new" onSubmit={submit} aria-label="New project">
      <input autoFocus aria-label="New project name" placeholder="Project name" value={name} onChange={(event) => setName(event.target.value)} />
      <select aria-label="Area" value={areaId} onChange={(event) => setAreaId(event.target.value)}>
        <option value="">No Area</option>
        {directory.areasByName().map((area) => (
          <option key={area.id} value={area.id}>
            {area.name}
          </option>
        ))}
      </select>
      {workspaces.length > 0 && (
        <select aria-label="Workspace" value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)}>
          <option value="">No Workspace</option>
          {workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              In {workspace.name}
            </option>
          ))}
        </select>
      )}
      {!workspaceId && (
        <label className="check">
          <input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} />
          Share with others
        </label>
      )}
      <NewFormActions disabled={saving || !name.trim()} saving={saving} onCancel={() => onDone()} />
    </form>
  );
}

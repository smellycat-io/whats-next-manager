import { useState, type FormEvent, type ReactNode } from "react";
import type { Epic, EpicInput } from "life-dashboard-shared-types";
import { deskSpacesOfProject, memberName, type TaskDirectory } from "life-dashboard-task-rules";
import { useDesksOf, useWorkspacePeople } from "life-dashboard-app-hooks";
import { api } from "../api";

type EpicFields = EpicInput & Pick<Epic, "name" | "ownerUserId">;

interface EpicFormProps {
  workspaceId: string;
  directory: TaskDirectory;
  /** What it starts with: an epic's own fields, or a new one's place and owner. */
  initial: Pick<Epic, "ownerUserId" | "projectId" | "deskId"> & Partial<Pick<Epic, "name" | "description">>;
  submitLabel: string;
  /** Resolves true once saved, so the form can close. */
  onSave: (fields: EpicFields) => Promise<boolean>;
  onCancel: () => void;
  /** Fixed by the task an epic comes from (EPICS.md, From a task): its Project, or its Project and desk too. */
  fixedPlace?: "project" | "all";
  /** Shown above the buttons, such as what stays with the task. */
  children?: ReactNode;
}

/** An epic's name, result, owner, Project and desk: Add an epic, and Epic settings (EPICS.md). */
export function EpicForm({ workspaceId, directory, initial, submitLabel, onSave, onCancel, fixedPlace, children }: EpicFormProps) {
  const [name, setName] = useState(initial.name ?? "");
  const [description, setDescription] = useState(initial.description ?? "");
  const [ownerUserId, setOwnerUserId] = useState(initial.ownerUserId);
  const [projectId, setProjectId] = useState(initial.projectId ?? "");
  const [deskId, setDeskId] = useState(initial.deskId ?? "");
  const [saving, setSaving] = useState(false);
  const people = useWorkspacePeople(api, workspaceId);
  const projects = directory.projectsInWorkspace(workspaceId);
  // The Workspace's desks, and its Project's when it has one.
  const desks = useDesksOf(api, projectId ? deskSpacesOfProject(projectId, directory) : [{ kind: "workspace", id: workspaceId }]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    // The desk stays while the Project does, even before the desks have loaded; a
    // new Project keeps it only if it's one of that Project's or the Workspace's.
    const deskStays = projectId === (initial.projectId ?? "") || desks.some((desk) => desk.id === deskId);
    await onSave({ name, description: description.trim() || null, ownerUserId, projectId: projectId || null, deskId: deskStays ? deskId || null : null });
    setSaving(false);
  }

  return (
    <form className="epic-form" onSubmit={(event) => void submit(event)}>
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Form the MAF trust" required maxLength={120} autoFocus />
      </label>
      <label>
        The result we want
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="The trust is set up and filed" maxLength={20000} rows={description.includes("\n") ? 6 : 2} />
      </label>
      <label>
        Owner
        <select value={ownerUserId} onChange={(event) => setOwnerUserId(event.target.value)}>
          {people.length === 0 && <option value={ownerUserId}>…</option>}
          {people.map((person) => (
            <option key={person.userId} value={person.userId}>
              {memberName(person)}
            </option>
          ))}
        </select>
      </label>
      {!fixedPlace && (
      <label>
        Project
        <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
          <option value="">None (across the Workspace)</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      )}
      {fixedPlace !== "all" && desks.length > 0 && (
        <label>
          Desk
          <select value={deskId} onChange={(event) => setDeskId(event.target.value)}>
            <option value="">None</option>
            {desks.map((desk) => (
              <option key={desk.id} value={desk.id}>
                {desk.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {children}
      <div className="desk-form-actions">
        <button type="submit" className="primary" disabled={saving || !name.trim()}>
          {submitLabel}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

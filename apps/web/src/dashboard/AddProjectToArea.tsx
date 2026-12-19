import { useState, type FormEvent } from "react";
import type { Area, Project, ProjectInput } from "life-dashboard-shared-types";
import { hashFor } from "../tasks/filter";

interface AddProjectToAreaProps {
  area: Area;
  createProject: (fields: ProjectInput) => Promise<Project | null>;
}

/** An Area dashboard's Add project: a new personal project filed under the Area (AREAS.md, Dashboard), opened once made. */
export function AddProjectToArea({ area, createProject }: AddProjectToAreaProps) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    const created = await createProject({ name: trimmed, areaIds: [area.id] });
    setBusy(false);
    if (created) window.location.hash = hashFor({ kind: "project", id: created.id });
  }

  return (
    <div className="add-project">
      <form onSubmit={create} aria-label={`New project in ${area.name}`}>
        <input autoFocus aria-label="New project name" placeholder="New project name" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" disabled={busy || !name.trim()}>
          Create
        </button>
      </form>
    </div>
  );
}

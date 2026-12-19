/** A Workspace's Project, as the pickers list it. */
export interface ProjectChoice {
  id: string;
  name: string;
}

/**
 * Which of a Workspace's Projects someone gets (COLLABORATION.md): all of
 * them, null, including any added later; or only those ticked, and
 * Projects added later only once someone adds them here.
 */
export function ProjectPicker({ projects, value, onChange, label }: { projects: ProjectChoice[]; value: string[] | null; onChange: (value: string[] | null) => void; label: string }) {
  const toggle = (id: string, on: boolean) => onChange(on ? [...(value ?? []), id] : (value ?? []).filter((each) => each !== id));
  return (
    <fieldset className="project-picker">
      <legend className="hint">{label}</legend>
      <label>
        <input type="radio" checked={value === null} onChange={() => onChange(null)} /> All Projects, and new ones
      </label>
      <label>
        <input type="radio" checked={value !== null} onChange={() => onChange([])} /> Only these
      </label>
      {value !== null && (
        <div className="project-picker-list">
          {projects.map((project) => (
            <label key={project.id}>
              <input type="checkbox" checked={value.includes(project.id)} onChange={(event) => toggle(project.id, event.target.checked)} /> {project.name}
            </label>
          ))}
          {value.length === 0 && <p className="hint">No Projects: they'll have the Workspace's chat and documents only.</p>}
        </div>
      )}
    </fieldset>
  );
}

/** How a person's Projects read in People: "All Projects" or "Only MAF, PEN". */
export function projectsSummary(projects: ProjectChoice[], value: string[] | null | undefined): string {
  if (value == null) return "All Projects";
  const names = projects.filter((project) => value.includes(project.id)).map((project) => project.name);
  return names.length ? `Only ${names.join(", ")}` : "No Projects";
}

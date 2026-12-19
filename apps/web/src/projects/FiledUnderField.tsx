import type { TaskDirectory } from "life-dashboard-task-rules";

interface FiledUnderFieldProps {
  /** What's being filed, for the label: "project" or "Workspace". */
  what: string;
  areaIds: string[];
  directory: TaskDirectory;
  /** A shared Project or a Workspace: the filing is the person's own. */
  shared: boolean;
  onChange: (areaIds: string[]) => void;
}

/** The one Area a project or Workspace is filed under, or none (AREAS.md, Filing). */
export function FiledUnderField({ what, areaIds, directory, shared, onChange }: FiledUnderFieldProps) {
  const areas = directory.areasByName();
  const current = areaIds.find((id) => directory.area(id)) ?? "";
  return (
    <label className="field">
      Filed under
      <select value={current} onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}>
        <option value="">No Area</option>
        {areas.map((area) => (
          <option key={area.id} value={area.id}>
            {area.name}
          </option>
        ))}
      </select>
      <span className="hint">
        {shared ? `Only you see this: it lists the ${what} under one of your Areas, and changes nothing for anyone else.` : `The ${what} shows under its Area in the sidebar and on the Area's dashboard.`}
      </span>
    </label>
  );
}

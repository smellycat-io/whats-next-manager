import type { AreaKind } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";
import { AREA_KIND_LABELS, type PlacementDraft } from "./placement";

interface PlacementPickerProps {
  directory: TaskDirectory;
  draft: PlacementDraft;
  onChange: (draft: PlacementDraft) => void;
}

/** Where a new task goes: Unsorted, an existing Area or project, or a new one made on the spot. */
export function PlacementPicker({ directory, draft, onChange }: PlacementPickerProps) {
  const update = (fields: Partial<PlacementDraft>) => onChange({ ...draft, ...fields });
  const areas = directory.areasByName();
  const projects = directory.projectsByName();

  return (
    <div className="placement">
      <select aria-label="Where" value={draft.choice} onChange={(event) => update({ choice: event.target.value })}>
        <option value="unsorted">Unsorted (the dispatcher files it)</option>
        {projects.length > 0 && (
          <optgroup label="Projects">
            {projects.map((project) => (
              <option key={project.id} value={`project:${project.id}`}>
                {project.name}
              </option>
            ))}
          </optgroup>
        )}
        {areas.length > 0 && (
          <optgroup label="Areas">
            {areas.map((area) => (
              <option key={area.id} value={`area:${area.id}`}>
                {area.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="New">
          <option value="newProject">New project…</option>
          <option value="newArea">New Area…</option>
        </optgroup>
      </select>

      {(draft.choice === "newProject" || draft.choice === "newArea") && (
        <input
          aria-label={draft.choice === "newArea" ? "New Area name" : "New project name"}
          placeholder={draft.choice === "newArea" ? "Area name" : "Project name"}
          value={draft.newName}
          onChange={(event) => update({ newName: event.target.value })}
        />
      )}

      {draft.choice === "newProject" && (
        <select aria-label="New project's Area" value={draft.newProjectAreaId} onChange={(event) => update({ newProjectAreaId: event.target.value })}>
          <option value="">No Area</option>
          {areas.map((area) => (
            <option key={area.id} value={area.id}>
              {area.name}
            </option>
          ))}
        </select>
      )}

      {draft.choice === "newArea" && (
        <>
          <select aria-label="Kind" value={draft.newAreaKind} onChange={(event) => update({ newAreaKind: event.target.value as AreaKind })}>
            <option value="" disabled>
              Kind…
            </option>
            {Object.entries(AREA_KIND_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Default priority" value={draft.newAreaLevelId} onChange={(event) => update({ newAreaLevelId: event.target.value })}>
            <option value="" disabled>
              Default priority…
            </option>
            {directory.levelsByUrgency().map((level) => (
              <option key={level.id} value={level.id}>
                {level.name}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}

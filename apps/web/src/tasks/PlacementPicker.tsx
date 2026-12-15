import type { TaskDirectory } from "life-dashboard-task-rules";
import { NewAreaFields } from "./NewAreaFields";
import { NEW_CHOICE, type PlacementDraft } from "./placement";

interface PlacementPickerProps {
  directory: TaskDirectory;
  draft: PlacementDraft;
  /** The chosen project's Areas; while non-empty the Area field shows them and can't change. */
  lockedAreaIds: string[];
  onChange: (draft: PlacementDraft) => void;
}

/** A new task's Area and project, each existing, new, or none (none of both means Unsorted). */
export function PlacementPicker({ directory, draft, lockedAreaIds, onChange }: PlacementPickerProps) {
  const update = (fields: Partial<PlacementDraft>) => onChange({ ...draft, ...fields });
  const areas = directory.areasByName();
  const locked = lockedAreaIds.length > 0;

  return (
    <div className="placement">
      <label>
        Area
        {locked ? (
          <select disabled value="locked" title="Set by the project">
            <option value="locked">{directory.areaNamesFor(lockedAreaIds).join(", ")}</option>
          </select>
        ) : (
          <select value={draft.areaChoice} onChange={(event) => update({ areaChoice: event.target.value })}>
            <option value="">No Area</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
            <option value={NEW_CHOICE}>New Area…</option>
          </select>
        )}
      </label>

      <label>
        Project
        <select value={draft.projectChoice} onChange={(event) => update({ projectChoice: event.target.value })}>
          <option value="">No project</option>
          {directory.personalProjectsByName().map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
          <option value={NEW_CHOICE}>New project…</option>
        </select>
      </label>

      {!locked && draft.areaChoice === NEW_CHOICE && (
        <div className="placement-new">
          <NewAreaFields
            directory={directory}
            values={draft.newArea}
            onChange={(newArea) => update({ newArea })}
          />
        </div>
      )}

      {draft.projectChoice === NEW_CHOICE && (
        <div className="placement-new">
          <input
            aria-label="New project name"
            placeholder="Project name (created in the Area above)"
            value={draft.newProjectName}
            onChange={(event) => update({ newProjectName: event.target.value })}
          />
        </div>
      )}
    </div>
  );
}

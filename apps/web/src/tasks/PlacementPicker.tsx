import type { AreaKind } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";
import { AREA_KIND_LABELS, NEW_CHOICE, type PlacementDraft } from "./placement";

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
          {directory.projectsByName().map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
          <option value={NEW_CHOICE}>New project…</option>
        </select>
      </label>

      {!locked && draft.areaChoice === NEW_CHOICE && (
        <div className="placement-new">
          <input
            aria-label="New Area name"
            placeholder="Area name"
            value={draft.newAreaName}
            onChange={(event) => update({ newAreaName: event.target.value })}
          />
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

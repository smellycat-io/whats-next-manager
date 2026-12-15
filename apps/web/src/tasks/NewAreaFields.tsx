import type { AreaKind } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { AREA_KIND_LABELS, type NewAreaValues } from "./placement";

interface NewAreaFieldsProps {
  directory: TaskDirectory;
  values: NewAreaValues;
  onChange: (values: NewAreaValues) => void;
}

/** The fields for a new Area, shared by the add-task form and the sidebar. */
export function NewAreaFields({ directory, values, onChange }: NewAreaFieldsProps) {
  const update = (fields: Partial<NewAreaValues>) => onChange({ ...values, ...fields });
  return (
    <>
      <input autoFocus aria-label="New Area name" placeholder="Area name" value={values.name} onChange={(event) => update({ name: event.target.value })} />
      <select aria-label="Kind" value={values.kind} onChange={(event) => update({ kind: event.target.value as AreaKind })}>
        <option value="" disabled>
          Kind…
        </option>
        {Object.entries(AREA_KIND_LABELS).map(([kind, label]) => (
          <option key={kind} value={kind}>
            {label}
          </option>
        ))}
      </select>
      <select aria-label="Default priority" value={values.levelId} onChange={(event) => update({ levelId: event.target.value })}>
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
  );
}

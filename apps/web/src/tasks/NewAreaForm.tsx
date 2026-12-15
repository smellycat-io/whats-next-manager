import { useState, type FormEvent } from "react";
import type { Area, AreaInput } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { NewAreaFields } from "./NewAreaFields";
import { EMPTY_AREA, newAreaFrom } from "./placement";

interface NewAreaFormProps {
  directory: TaskDirectory;
  onCreate: (fields: AreaInput) => Promise<Area | null>;
  /** Called with the new Area once saved, or with nothing on Cancel. */
  onDone: (area?: Area) => void;
}

/** The sidebar's small form for a new Area. */
export function NewAreaForm({ directory, onCreate, onDone }: NewAreaFormProps) {
  const [values, setValues] = useState(EMPTY_AREA);
  const [saving, setSaving] = useState(false);
  const result = newAreaFrom(values);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if ("missing" in result) return;
    setSaving(true);
    const created = await onCreate(result.area);
    setSaving(false);
    if (created) onDone(created);
  }

  return (
    <form className="nav-new" onSubmit={submit} aria-label="New Area">
      <NewAreaFields directory={directory} values={values} onChange={setValues} />
      <NewFormActions disabled={saving || "missing" in result} saving={saving} onCancel={() => onDone()} />
    </form>
  );
}

/** Add and Cancel, shared by the sidebar's new-Area and new-project forms. */
export function NewFormActions({ disabled, saving, onCancel }: { disabled: boolean; saving: boolean; onCancel: () => void }) {
  return (
    <div className="nav-new-actions">
      <button type="submit" disabled={disabled}>
        {saving ? "Adding…" : "Add"}
      </button>
      <button type="button" className="quiet" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

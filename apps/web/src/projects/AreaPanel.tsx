import { useState } from "react";
import type { Area, AreaInput, AreaKind } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";
import { AREA_KIND_LABELS } from "../tasks/placement";
import { NameField } from "./NameField";

interface AreaPanelProps {
  area: Area;
  directory: TaskDirectory;
  /** Shows a saved change to this Area. */
  onSaved: (area: Area) => void;
  onClose: () => void;
}

/**
 * An Area's settings: its name, its kind (Life, Work or Project; at most
 * one Work Area, ARCHITECTURE.md) and its default priority level, which
 * its tasks and projects take unless they have their own.
 */
export function AreaPanel({ area, directory, onSaved, onClose }: AreaPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(fields: Partial<AreaInput>) {
    setBusy(true);
    try {
      onSaved(await api.updateArea(area.id, fields));
      setError(null);
    } catch (saveError) {
      setError(`Couldn't save: ${messageOf(saveError)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="task-panel project-panel" aria-label="Area settings">
      <header>
        <h2>{area.name}</h2>
        <button type="button" className="quiet" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {error && <p className="status error">{error}</p>}
      <NameField name={area.name} disabled={busy} disabledReason="Saving…" onSave={(name) => void save({ name })} />
      <label className="field">
        Priority level
        <select value={area.defaultPriorityLevelId} disabled={busy} onChange={(event) => void save({ defaultPriorityLevelId: event.target.value })}>
          {directory.levelsByUrgency().map((level, index) => (
            <option key={level.id} value={level.id}>
              {index + 1}. {level.name}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">Its tasks and projects sit on this level of your Priority Ladder unless they have their own.</p>
      <label className="field">
        Kind
        <select value={area.kind} disabled={busy} onChange={(event) => void save({ kind: event.target.value as AreaKind })}>
          {(Object.keys(AREA_KIND_LABELS) as AreaKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {AREA_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">Work time can be billed. You can have one Work Area.</p>
    </aside>
  );
}

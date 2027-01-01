import { useState } from "react";
import type { Area, AreaInput, AreaKind, ArchivedDocuments } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { api } from "../api";
import { AREA_KIND_LABELS } from "../tasks/placement";
import { hashFor } from "../tasks/filter";
import { ConfirmButton } from "./ConfirmButton";
import { NameField } from "./NameField";
import { Heading } from "../layout/Heading";

interface AreaPanelProps {
  area: Area;
  directory: TaskDirectory;
  /** Shows a saved change to this Area. */
  onSaved: (area: Area) => void;
  /** Reloads everything, once the Area is archived. */
  onArchived: () => Promise<void>;
  onClose: () => void;
}

/**
 * An Area's settings: its name, its kind (Life, Work or Project; at most
 * one Work Area, ARCHITECTURE.md) and its default priority level, which
 * its tasks and projects take unless they have their own.
 */
export function AreaPanel({ area, directory, onSaved, onArchived, onClose }: AreaPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<ArchivedDocuments>("keep");

  async function archive() {
    setBusy(true);
    try {
      await api.archiveArea(area.id, documents);
      window.location.hash = hashFor({ kind: "all" });
      await onArchived();
      onClose();
    } catch (archiveError) {
      setError(`Couldn't archive it: ${messageOf(archiveError)}`);
      setBusy(false);
    }
  }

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
    <aside className="task-panel project-panel area-panel" aria-label="Area settings">
      <header>
        <Heading level={2}>{area.name}</Heading>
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
      <section className="panel-section" aria-label="Archiving">
        <Heading level={3}>Archive</Heading>
        <p className="hint">Hides this Area and the tasks filed only under it. Its projects stay. You can restore it from Account.</p>
        <fieldset className="choice-list" disabled={busy}>
          <legend>Its Documents</legend>
          <label>
            <input type="radio" name="archived-documents" checked={documents === "keep"} onChange={() => setDocuments("keep")} /> Keep them with the Area
          </label>
          <label>
            <input type="radio" name="archived-documents" checked={documents === "home"} onChange={() => setDocuments("home")} /> Move them to a “{area.name}” folder in
            your Documents
          </label>
        </fieldset>
        <ConfirmButton disabled={busy} confirmLabel="Archive it" onConfirm={() => void archive()}>
          Archive this Area
        </ConfirmButton>
      </section>
    </aside>
  );
}

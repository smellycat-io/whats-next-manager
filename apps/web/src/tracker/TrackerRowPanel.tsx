import { useState } from "react";
import { OWNERSHIP_OPTIONS, TRACKER_TEMPLATE, type TrackerRow, type TrackerRowInput, type TrackerTab } from "life-dashboard-shared-types";
import type { DriveSpace } from "life-dashboard-api-client";
import { columnsOf } from "life-dashboard-task-rules";
import { BudgetSection } from "../budget/BudgetSection";

interface TrackerRowPanelProps {
  /** The row to edit, or a new row's tab and section. */
  row: TrackerRow | { tab: TrackerTab; ledBy: string | null };
  /** The tracker's space, where a program's budget lives. */
  space: DriveSpace;
  canEdit: boolean;
  /** A program's budget, for those who can see it (PERMISSIONS.md); null hides it. */
  budget: { canEdit: boolean } | null;
  /** Makes a task from an Operations row, when the page has a Project to put it in. */
  onMakeTask?: (row: TrackerRow) => void;
  onSave: (fields: TrackerRowInput) => Promise<boolean>;
  onDelete?: () => void;
  onClose: () => void;
}

/** Grows a box to fit its text, so long notes read without scrolling inside it. */
function fitToText(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${box.scrollHeight + 2}px`;
}

/** A tracker row's every column to read or edit, and the client's answer to its questions. */
export function TrackerRowPanel({ row, space, canEdit, budget, onMakeTask, onSave, onDelete, onClose }: TrackerRowPanelProps) {
  const saved = "id" in row ? row : null;
  const [cells, setCells] = useState<Record<string, string>>(saved?.cells ?? {});
  const [answer, setAnswer] = useState(saved?.clientAnswer ?? "");
  const columns = columnsOf({ tab: row.tab, ledBy: row.ledBy });

  async function save() {
    const all = Object.fromEntries(columns.map((column) => [column.id, cells[column.id] ?? ""]));
    if (await onSave(saved ? { cells: all, clientAnswer: answer } : { tab: row.tab, ledBy: row.ledBy, cells: all })) onClose();
  }

  return (
    <aside className="task-panel tracker-row-panel" aria-label={saved ? cells.name : "New row"}>
      <header>
        <h2>{saved ? saved.cells.name : `New ${TRACKER_TEMPLATE[row.tab].label} row`}</h2>
        <button type="button" className="quiet" onClick={onClose}>
          Close
        </button>
      </header>
      {row.ledBy && <p className="hint">Led by {row.ledBy}</p>}
      {columns.map((column) => (
        <label key={column.id} className="field">
          <span>{column.label}</span>
          {column.kind === "ownership" ? (
            <select value={cells[column.id] ?? ""} disabled={!canEdit} onChange={(event) => setCells({ ...cells, [column.id]: event.target.value })}>
              <option value="">—</option>
              {OWNERSHIP_OPTIONS.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          ) : (
            <textarea
              ref={fitToText}
              rows={column.id === "name" || column.kind === "currency" ? 1 : 2}
              className={column.kind === "questions" ? "ask-input" : undefined}
              value={cells[column.id] ?? ""}
              readOnly={!canEdit}
              onChange={(event) => {
                setCells({ ...cells, [column.id]: event.target.value });
                fitToText(event.target);
              }}
            />
          )}
        </label>
      ))}
      {saved && (
        <label className="field">
          <span>Client's answer</span>
          <textarea ref={fitToText} rows={2} value={answer} readOnly={!canEdit} placeholder="Answers to this row's questions. The PM agent folds them in." onChange={(event) => {
              setAnswer(event.target.value);
              fitToText(event.target);
            }}
          />
        </label>
      )}
      {canEdit && (
        <div className="panel-actions">
          <button type="button" onClick={() => void save()} disabled={!(cells.name ?? "").trim()}>
            Save
          </button>
          {saved && onMakeTask && !saved.taskId && (
            <button type="button" className="quiet" onClick={() => onMakeTask(saved)}>
              Make a task
            </button>
          )}
          {saved?.taskId && <span className="hint">Has a task</span>}
          {onDelete && (
            <button type="button" className="quiet danger" onClick={onDelete}>
              Delete row
            </button>
          )}
        </div>
      )}
      {/* A program's dashboard: its budget, with its tasks' costs (BUDGETS.md). */}
      {saved && saved.tab === "programs" && budget && <BudgetSection space={space} programId={saved.id} canEdit={budget.canEdit} />}
    </aside>
  );
}

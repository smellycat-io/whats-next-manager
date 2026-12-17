import { useRef, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { TRACKER_TABS, TRACKER_TEMPLATE, type TrackerRow, type TrackerTab } from "life-dashboard-shared-types";
import { assetTotals, columnsOf, formatCurrency, openQuestions, questionsMessage, trackerRowsFromSheets } from "life-dashboard-task-rules";
import { api } from "../api";
import { storeFile } from "../drive/store-file";
import { messageOf } from "../errors";
import { TrackerCell } from "./TrackerCell";
import { TrackerRowPanel } from "./TrackerRowPanel";
import { useTracker } from "./useTracker";
import { readXlsx } from "./xlsx";

interface TrackerPageProps {
  space: DriveSpace;
  /** The client or organization the tracker is about, for the questions message. */
  name: string;
  /** Members and owners, the client among them, edit and answer. */
  canEdit: boolean;
  /** Whether the person sees, and changes, programs' budgets (PERMISSIONS.md). */
  canSeeBudget: boolean;
  canEditBudget: boolean;
  /** A shared Project's id, where tasks made from Operations rows go. */
  taskProjectId?: string;
  onTasksMade?: () => void;
}

type Editing = TrackerRow | { tab: TrackerTab; ledBy: string | null } | null;

/**
 * A client's project tracker (TRACKER.md): Programs, Operations & To-Dos
 * and Assets, with every open question in one list to send the client.
 */
export function TrackerPage({ space, name, canEdit, canSeeBudget, canEditBudget, taskProjectId, onTasksMade }: TrackerPageProps) {
  const tracker = useTracker(space);
  const [tab, setTab] = useState<TrackerTab>("programs");
  const [editing, setEditing] = useState<Editing>(null);
  const [showQuestions, setShowQuestions] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const questions = openQuestions(tracker.rows);
  const onTab = tracker.rows.filter((row) => row.tab === tab);
  const sections = [...new Set(onTab.map((row) => row.ledBy))];
  const totals = assetTotals(tracker.rows);

  async function importFile(file: File) {
    setNotice(null);
    try {
      const rows = trackerRowsFromSheets(await readXlsx(file));
      if (rows.length === 0) throw new Error("no Programs, Operations or Assets rows found");
      if (tracker.rows.length > 0 && !window.confirm(`Replace this tracker's ${tracker.rows.length} rows with the ${rows.length} in "${file.name}"?`)) return;
      if (!(await tracker.replaceAll(rows))) return;
      await storeFile(space, file, null);
      setNotice(`Imported ${rows.length} rows and saved "${file.name}" in Documents.`);
    } catch (importError) {
      tracker.reportError(`Couldn't import "${file.name}": ${messageOf(importError)}`);
    }
  }

  async function makeTask(row: TrackerRow) {
    if (!taskProjectId) return;
    const description = [row.cells.description, row.cells.deadlines && `Deadlines: ${row.cells.deadlines}`, "From the project tracker."].filter(Boolean).join("\n\n");
    try {
      const task = await api.createTask({ name: row.cells.name, description, source: "web" }, taskProjectId);
      await tracker.update(row.id, { taskId: task.id });
      onTasksMade?.();
      return true;
    } catch (taskError) {
      tracker.reportError(`Couldn't make a task for "${row.cells.name}": ${messageOf(taskError)}`);
      return false;
    }
  }

  async function makeAllTasks() {
    const waiting = tracker.rows.filter((row) => row.tab === "operations" && !row.taskId);
    let made = 0;
    for (const row of waiting) if (await makeTask(row)) made++;
    setNotice(`Made ${made} task${made === 1 ? "" : "s"} from Operations & To-Dos.`);
  }

  async function copyQuestions() {
    await navigator.clipboard.writeText(questionsMessage(name, questions));
    setNotice("Copied the questions as one message.");
  }

  return (
    <div className={`tracker${editing ? " with-panel" : ""}`}>
      <div className="tracker-main">
        <div className="tracker-toolbar">
          <div className="view-switch" role="tablist" aria-label="Tracker tabs">
            {TRACKER_TABS.map((id) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                {TRACKER_TEMPLATE[id].label} <span className="count">{tracker.rows.filter((row) => row.tab === id).length}</span>
              </button>
            ))}
          </div>
          <button type="button" className="quiet" aria-expanded={showQuestions} onClick={() => setShowQuestions((open) => !open)}>
            Open questions ({questions.length})
          </button>
          {canEdit && (
            <>
              <button type="button" className="quiet" onClick={() => setEditing({ tab, ledBy: null })}>
                + Add row
              </button>
              <button type="button" className="quiet" onClick={() => filePicker.current?.click()}>
                Import spreadsheet
              </button>
              <input
                ref={filePicker}
                type="file"
                hidden
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void importFile(file);
                }}
              />
              {taskProjectId && tracker.rows.some((row) => row.tab === "operations" && !row.taskId) && (
                <button type="button" className="quiet" onClick={() => void makeAllTasks()}>
                  Make tasks from To-Dos
                </button>
              )}
            </>
          )}
        </div>
        {tracker.error && <p className="status error">{tracker.error}</p>}
        {notice && <p className="status">{notice}</p>}

        {showQuestions && (
          <section className="tracker-questions" aria-label="Open questions">
            <div className="tracker-questions-top">
              <h2>Open questions for {name}</h2>
              <button type="button" onClick={() => void copyQuestions()} disabled={questions.length === 0}>
                Copy as one message
              </button>
            </div>
            {questions.length === 0 ? (
              <p className="empty">Nothing left to ask.</p>
            ) : (
              <ul>
                {questions.map((question, index) => (
                  <li key={`${question.rowId}-${index}`}>
                    <button type="button" className="link-button" onClick={() => setEditing(tracker.rows.find((row) => row.id === question.rowId) ?? null)}>
                      {question.rowName}
                    </button>{" "}
                    <span className="hint">· {TRACKER_TEMPLATE[question.tab].label}{question.column === "Q's to fill in" ? "" : ` · ${question.column}`}</span>
                    <div className="ask">{question.text.toUpperCase()}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <p className="hint">{TRACKER_TEMPLATE[tab].about}</p>
        {tracker.loading ? (
          <p className="empty">Loading…</p>
        ) : onTab.length === 0 ? (
          <p className="empty">Nothing here yet.{canEdit ? " Add a row, or import a tracker spreadsheet." : ""}</p>
        ) : (
          sections.map((ledBy) => {
            const rows = onTab.filter((row) => row.ledBy === ledBy);
            const columns = columnsOf({ tab, ledBy });
            return (
              <section key={ledBy ?? ""} className="tracker-section">
                {ledBy && <h3>Led by {ledBy}</h3>}
                <div className="tracker-table-wrap">
                  <table className="tracker-table">
                    <thead>
                      <tr>
                        {columns.map((column) => (
                          <th key={column.id} scope="col">
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id} onClick={() => setEditing(row)} aria-selected={editing !== null && "id" in editing && editing.id === row.id}>
                          {columns.map((column) =>
                            column.id === "name" ? (
                              <th key={column.id} scope="row">
                                <button type="button" className="link-button" onClick={() => setEditing(row)}>
                                  {row.cells.name}
                                </button>
                                {row.clientAnswer && <span className="answered">Client answered</span>}
                              </th>
                            ) : (
                              <td key={column.id} className={`col-${column.kind}`}>
                                <TrackerCell column={column} value={row.cells[column.id]} />
                              </td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })
        )}
        {tab === "assets" && (
          <p className="tracker-totals">
            Owned <b>{formatCurrency(String(totals.owned))}</b> · Promised <b>{formatCurrency(String(totals.promised))}</b>
            <span className="hint"> · counts only values that are numbers</span>
          </p>
        )}
      </div>
      {editing && (
        <TrackerRowPanel
          key={"id" in editing ? editing.id : `new-${editing.tab}`}
          row={editing}
          space={space}
          canEdit={canEdit}
          budget={canSeeBudget ? { canEdit: canEditBudget } : null}
          onMakeTask={taskProjectId && editing.tab === "operations" ? (row) => void makeTask(row).then(() => setEditing(null)) : undefined}
          onSave={(fields) => ("id" in editing ? tracker.update(editing.id, fields) : tracker.add(fields))}
          onDelete={"id" in editing && canEdit ? () => void tracker.remove(editing.id).then((removed) => removed && setEditing(null)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

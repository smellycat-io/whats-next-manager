import { useRef, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { RETIRED_TRACKER_TAB, TRACKER_TABS, TRACKER_TEMPLATE, type TrackerRow, type TrackerTab } from "life-dashboard-shared-types";
import { assetTotals, columnsOf, formatCurrency, openQuestions, questionsMessage, trackerRowsFromSheets } from "life-dashboard-task-rules";
import { api } from "../api";
import { storeFile } from "../drive/store-file";
import { messageOf } from "../errors";
import { TrackerCell } from "./TrackerCell";
import { TrackerRowPanel } from "./TrackerRowPanel";
import { useTracker } from "./useTracker";
import { readXlsx } from "./xlsx";
import { Heading } from "../layout/Heading";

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
  /** A shared Project's tracker: where its old to-dos move. */
  taskProjectId?: string;
  /** A Workspace's tracker: the Projects its old to-dos can move into. */
  moveProjects?: { id: string; name: string }[];
  onTasksMade?: () => void;
}

type Editing = TrackerRow | { tab: TrackerTab; ledBy: string | null } | null;

/**
 * A client's project tracker (TRACKER.md): Programs and Assets, with
 * every open question in one list to send the client. To-dos are tasks;
 * rows left on the old Operations & To-Dos tab move to the task list.
 */
export function TrackerPage({ space, name, canEdit, canSeeBudget, canEditBudget, taskProjectId, moveProjects = [], onTasksMade }: TrackerPageProps) {
  const tracker = useTracker(space);
  const [tab, setTab] = useState<TrackerTab>("programs");
  const [editing, setEditing] = useState<Editing>(null);
  const [showQuestions, setShowQuestions] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const questions = openQuestions(tracker.rows);
  const retired = tracker.rows.filter((row) => row.tab === RETIRED_TRACKER_TAB);
  const onTab = tracker.rows.filter((row) => row.tab === tab);
  const sections = [...new Set(onTab.map((row) => row.ledBy))];
  const totals = assetTotals(tracker.rows);

  async function importFile(file: File) {
    setNotice(null);
    try {
      const rows = trackerRowsFromSheets(await readXlsx(file));
      if (rows.length === 0) throw new Error("no Programs or Assets rows found");
      if (tracker.rows.length > 0 && !window.confirm(`Replace this tracker's ${tracker.rows.length} rows with the ${rows.length} in "${file.name}"?`)) return;
      if (!(await tracker.replaceAll(rows))) return;
      await storeFile(space, file, null);
      setNotice(`Imported ${rows.length} rows and saved "${file.name}" in Documents.`);
    } catch (importError) {
      tracker.reportError(`Couldn't import "${file.name}": ${messageOf(importError)}`);
    }
  }

  /** Moves an old Operations & To-Dos row into a Project's tasks: a task made from it, and the row gone. */
  async function moveToTasks(row: TrackerRow, projectId: string) {
    const description = [row.cells.description, row.cells.deadlines && `Deadlines: ${row.cells.deadlines}`, "From the project tracker."].filter(Boolean).join("\n\n");
    try {
      if (!row.taskId) await api.createTask({ name: row.cells.name, description, source: "web" }, projectId);
      await tracker.remove(row.id);
      onTasksMade?.();
      return true;
    } catch (taskError) {
      tracker.reportError(`Couldn't make a task for "${row.cells.name}": ${messageOf(taskError)}`);
      return false;
    }
  }

  async function moveAllToTasks(projectId: string) {
    let moved = 0;
    for (const row of retired) if (await moveToTasks(row, projectId)) moved++;
    setNotice(`Moved ${moved} to-do${moved === 1 ? "" : "s"} into the task list.`);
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
            </>
          )}
        </div>
        {retired.length > 0 && canEdit && (
          <RetiredRows count={retired.length} projectId={taskProjectId} projects={moveProjects} onMove={(projectId) => void moveAllToTasks(projectId)} />
        )}
        {tracker.error && <p className="status error">{tracker.error}</p>}
        {notice && <p className="status">{notice}</p>}

        {showQuestions && (
          <section className="tracker-questions" aria-label="Open questions">
            <div className="tracker-questions-top">
              <Heading level={2}>Open questions for {name}</Heading>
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
                {ledBy && <Heading level={3}>Led by {ledBy}</Heading>}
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
          onSave={(fields) => ("id" in editing ? tracker.update(editing.id, fields) : tracker.add(fields))}
          onDelete={"id" in editing && canEdit ? () => void tracker.remove(editing.id).then((removed) => removed && setEditing(null)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/**
 * The rows still on the retired Operations & To-Dos tab: to-dos belong in
 * the task list now (TRACKER.md), so they move into a Project's tasks.
 */
function RetiredRows({ count, projectId, projects, onMove }: { count: number; projectId?: string; projects: { id: string; name: string }[]; onMove: (projectId: string) => void }) {
  const [chosen, setChosen] = useState(projectId ?? projects[0]?.id ?? "");
  return (
    <p className="status retired-rows">
      {count} row{count === 1 ? "" : "s"} from the old Operations &amp; To-Dos tab belong in the task list now.{" "}
      {!projectId && projects.length > 0 && (
        <select aria-label="Project to move them into" value={chosen} onChange={(event) => setChosen(event.target.value)}>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      )}{" "}
      {chosen ? (
        <button type="button" onClick={() => onMove(chosen)}>
          Move them to tasks
        </button>
      ) : (
        <span className="hint">Add a Project to this Workspace to move them into.</span>
      )}
    </p>
  );
}

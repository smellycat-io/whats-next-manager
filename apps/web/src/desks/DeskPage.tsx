import { useState, type FormEvent } from "react";
import type { Desk, DeskGap, ManagerChat, ManagerMessage, Project } from "life-dashboard-shared-types";
import { type DeskSpace, deskReports, deskTasks, localToday, mayEditDesks, mayInDeskSpace, statusChange, waitingLookup } from "life-dashboard-task-rules";
import { ManagerPrompt } from "../dashboard/ManagerPrompt";
import { shortDate } from "../dates";
import { accessFor } from "../projects/access";
import { Heading } from "../layout/Heading";
import { ConfirmButton } from "../projects/ConfirmButton";
import { TaskCard } from "../tasks/TaskCard";
import { hashFor } from "../tasks/filter";
import type { TasksState } from "../tasks/useTasks";
import { DeskForm } from "./DeskForm";
import { GapsCard } from "./GapsCard";
import { LatestReport } from "./LatestReport";
import { ReportView } from "./ReportView";
import { useDesks } from "./useDesks";

interface DeskPageProps {
  space: DeskSpace;
  deskId: string;
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
  currentUserId: string | null;
  /** Opens the space's Documents, where the desk's reports are. */
  onOpenDocuments: () => void;
}

/**
 * A desk's page (DESKS.md, The desk page): its breadcrumb, name and
 * settings, its tasks with Add a task, its reports, and what it covers.
 * Its manager asks the desk's own manager, with the latest report under
 * it. Gaps come in a later step of the build order.
 */
export function DeskPage({ space, deskId, tasksState, currentUserId, onOpenTask, onOpenDocuments }: DeskPageProps) {
  const { allTasks, directory, updateTask, refresh } = tasksState;
  const { desks, documents, error, reload, update, remove, checkGaps, handleGap, research } = useDesks(space);
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  // A chat started from the page (a gap check, Research it), shown in the desk's manager prompt.
  const [started, setStarted] = useState<{ chat: ManagerChat; firstMessages: ManagerMessage[] } | null>(null);
  const [checking, setChecking] = useState(false);
  // A gap being turned into a task: Add a task opens with its text.
  const [taskFrom, setTaskFrom] = useState<DeskGap | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingCovers, setEditingCovers] = useState(false);
  const desk = desks?.find((each) => each.id === deskId);
  const canEdit = mayEditDesks(space, directory);
  const project = space.kind === "project" ? directory.project(space.id) : undefined;
  const workspace = space.kind === "workspace" ? directory.workspace(space.id) : project?.workspaceId ? directory.workspace(project.workspaceId) : undefined;
  const spaceName = project?.name ?? workspace?.name ?? "";
  const back = hashFor(space);

  if (desks === null) return <p className="empty">{error ?? "Loading…"}</p>;
  if (!desk) {
    return (
      <p className="empty">
        This desk isn't here any more. <a href={back}>Back to {spaceName}</a>
      </p>
    );
  }

  if (openReportId) {
    return (
      <ReportView
        space={space}
        reportId={openReportId}
        canEdit={mayInDeskSpace(space, directory, "documents", "edit")}
        onBack={() => {
          setOpenReportId(null);
          void reload();
        }}
      />
    );
  }

  const tasks = deskTasks(desk, allTasks);
  const canAsk = mayInDeskSpace(space, directory, "manager", "edit");
  const reports = deskReports(desk, documents);
  const today = localToday();
  const waitingOn = waitingLookup(allTasks, today);

  return (
    <div className="desk-page">
      <header className="space-header">
        <p className="breadcrumb">
          {workspace && space.kind === "project" && (
            <>
              <a href={hashFor({ kind: "workspace", id: workspace.id })}>{workspace.name}</a> /{" "}
            </>
          )}
          <a href={back}>{spaceName}</a> / Desks
        </p>
        <div className="space-title">
          <Heading level={1}>{desk.name}</Heading>
          <span className="kind-badge">Desk</span>
          {canEdit && (
            <button type="button" className="link-button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((open) => !open)}>
              Desk settings
            </button>
          )}
        </div>
      </header>
      {error && <p className="status error">{error}</p>}
      {settingsOpen && (
        <section className="dash-card" aria-label="Desk settings">
          <DeskForm
            initial={desk}
            submitLabel="Save"
            onSave={async (fields) => {
              const saved = await update(desk.id, fields);
              if (saved) setSettingsOpen(false);
              return saved !== null;
            }}
            onCancel={() => setSettingsOpen(false)}
          />
          <p className="hint">
            {tasks.length > 0 ? "Take its tasks off the desk to delete it. " : ""}Deleting a desk keeps its reports in Documents.
          </p>
          <ConfirmButton confirmLabel="Delete the desk" disabled={tasks.length > 0} onConfirm={() => void remove(desk.id).then((done) => done && (window.location.hash = back))}>
            Delete desk
          </ConfirmButton>
        </section>
      )}
      <div className="desk-columns">
        <div className="desk-main">
          {canAsk && (
            <ManagerPrompt
              key={desk.id}
              space={space}
              kind={space.kind}
              shared={!project || project.shared}
              currentUserId={currentUserId}
              started={started}
              desk={{ id: desk.id, name: desk.name, about: `Reads ${spaceName}'s Documents, its tracker, and its tasks with their notes. Reports go in Documents › Desks › ${desk.name}.` }}
              onChanged={() => {
                setChecking(false);
                void reload();
                void refresh();
              }}
            />
          )}
          {reports[0] && <LatestReport report={reports[0]} documents={documents} tasks={allTasks} spaceName={spaceName} onOpen={() => setOpenReportId(reports[0].id)} />}
          <GapsCard
            desk={desk}
            spaceName={spaceName}
            canAsk={canAsk}
            canAddTasks={mayInDeskSpace(space, directory, "tasks", "edit")}
            checking={checking}
            onCheck={() =>
              void checkGaps(desk.id).then((chat) => {
                if (!chat) return;
                setChecking(true);
                setStarted({ chat: chat.chat, firstMessages: chat.messages });
              })
            }
            onResearch={(gap) =>
              void research(desk.id, gap.text).then((chat) => {
                if (!chat) return;
                setStarted({ chat: chat.chat, firstMessages: chat.messages });
                void handleGap(desk.id, gap.id);
              })
            }
            onAddTask={setTaskFrom}
          />
          <section className="dash-card" aria-labelledby="desk-tasks">
            <header className="dash-card-header">
              <Heading level={2} id="desk-tasks">
                Tasks
              </Heading>
            </header>
            {tasks.length === 0 && <p className="hint">No tasks on this desk yet.</p>}
            {tasks.map((task) => (
              <TaskCard
                key={task.id}
                layout="row"
                task={task}
                directory={directory}
                today={today}
                waiting={waitingOn(task)}
                note={task.reportId ? { tone: "attached", label: "Report attached" } : null}
                selected={false}
                onSelect={onOpenTask}
                onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
                onPriority={(taskId, importance) => void updateTask(taskId, { importance })}
              />
            ))}
            <AddDeskTask
              key={taskFrom?.id ?? "new"}
              desk={desk}
              space={space}
              tasksState={tasksState}
              initialName={taskFrom?.text}
              onAdded={() => {
                if (taskFrom) void handleGap(desk.id, taskFrom.id);
                setTaskFrom(null);
              }}
            />
          </section>
        </div>
        <div className="desk-side">
          <section className="dash-card" aria-labelledby="desk-reports">
            <header className="dash-card-header">
              <Heading level={2} id="desk-reports">
                Reports
              </Heading>
              <button type="button" className="link-button" onClick={onOpenDocuments}>
                All in Documents
              </button>
            </header>
            {reports.length === 0 ? (
              <p className="hint">No reports yet. Notes put in Documents › Desks › {desk.name} show here.</p>
            ) : (
              <ul className="desk-reports">
                {reports.map((report) => (
                  <li key={report.id}>
                    <button type="button" className="link-button" onClick={() => setOpenReportId(report.id)}>
                      {report.name}
                    </button>
                    <span className="hint">{shortDate(report.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="dash-card" aria-labelledby="desk-covers">
            <header className="dash-card-header">
              <Heading level={2} id="desk-covers">
                What this desk covers
              </Heading>
              {canEdit && !editingCovers && (
                <button type="button" className="link-button" onClick={() => setEditingCovers(true)}>
                  Edit
                </button>
              )}
            </header>
            {editingCovers ? (
              <DeskForm
                initial={desk}
                submitLabel="Save"
                onSave={async (fields) => {
                  const saved = await update(desk.id, fields);
                  if (saved) setEditingCovers(false);
                  return saved !== null;
                }}
                onCancel={() => setEditingCovers(false)}
              />
            ) : (
              <p>{desk.covers || "Nothing written yet."}</p>
            )}
            <p className="hint">The manager uses this to decide what counts as a gap.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

/**
 * Add a task, straight onto the desk: into its project, or on a
 * Workspace's desk into one of its Projects the person can add tasks to.
 */
/** Add a task, straight onto the desk; from a gap, it opens with the gap's text. */
function AddDeskTask({ desk, space, tasksState, initialName, onAdded }: { desk: Desk; space: DeskSpace; tasksState: TasksState; initialName?: string; onAdded?: () => void }) {
  const { directory, addTask } = tasksState;
  const choices: Project[] =
    space.kind === "workspace"
      ? directory.projectsInWorkspace(space.id).filter((project) => accessFor(project.role)("tasks", "edit"))
      : [directory.project(space.id)].filter((project): project is Project => project !== undefined && (!project.shared || accessFor(project.role)("tasks", "edit")));
  const [open, setOpen] = useState(initialName !== undefined);
  const [name, setName] = useState(initialName ?? "");
  const [projectId, setProjectId] = useState("");
  if (choices.length === 0) return null;
  if (!open) {
    return (
      <button type="button" className="outline-button small" onClick={() => setOpen(true)}>
        Add a task
      </button>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // The pick, or the first choice: the list may have loaded after the form first showed.
    const project = choices.find((each) => each.id === projectId) ?? choices[0];
    if (!name.trim()) return;
    const added = await addTask({ name: name.trim(), deskId: desk.id }, project.shared ? { sharedProjectId: project.id } : { area: null, project: { projectId: project.id } });
    if (added) {
      setName("");
      setOpen(false);
      onAdded?.();
    }
  }

  return (
    <form className="desk-add-task" onSubmit={(event) => void submit(event)}>
      <input aria-label="Task name" value={name} onChange={(event) => setName(event.target.value)} placeholder="What needs doing for this desk?" autoFocus />
      {choices.length > 1 && (
        <select aria-label="Project" value={projectId || choices[0].id} onChange={(event) => setProjectId(event.target.value)}>
          {choices.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className="primary" disabled={!name.trim()}>
        Add
      </button>
      <button type="button" className="quiet" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}

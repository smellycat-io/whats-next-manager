import { useState } from "react";
import { can } from "life-dashboard-shared-types";
import { commentAuthor, deskTaskProjects, epicSummary, epicTasks, localToday, memberName, placeTask, statusChange, waitingLookup, WORDS, capitalized } from "life-dashboard-task-rules";
import { useEpicComments, useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
import { api } from "../api";
import { useCurrentUserId } from "../auth/useCurrentUserId";
import { shortDate } from "../dates";
import { useDragReorder } from "../layout/useDragReorder";
import { ConfirmButton } from "../projects/ConfirmButton";
import { hashFor } from "../tasks/filter";
import { QuickAddTask } from "../tasks/QuickAddTask";
import { TASK_ID_DRAG_TYPE } from "../tasks/TaskCard";
import { TaskComments } from "../tasks/TaskComments";
import { TaskGroup } from "../tasks/TaskList";
import type { TasksState } from "../tasks/useTasks";
import { EpicForm } from "./EpicForm";
import { EpicHeader } from "./EpicHeader";

interface EpicPageProps {
  workspaceId: string;
  epicId: string;
  tasksState: TasksState;
  selectedTaskId: string | null;
  onOpenTask: (taskId: string) => void;
}

const counted = (count: number) => `${count} task${count === 1 ? "" : "s"}`;

/**
 * An epic's page (EPICS.md): where it stands, its tasks in the order
 * everyone shares, Add a task straight into it, and Close epic, which it
 * suggests once every task is done. A closed epic stays here to read. One
 * turned from a task has that task's comments, and Make it a task again.
 */
export function EpicPage({ workspaceId, epicId, tasksState, selectedTaskId, onOpenTask }: EpicPageProps) {
  const { allTasks, directory, updateTask, refresh } = tasksState;
  const { epics, error, update, remove, saveTaskOrder, backToTask } = useEpics(api, workspaceId);
  const people = useWorkspacePeople(api, workspaceId);
  const currentUserId = useCurrentUserId();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const epic = epics?.find((each) => each.id === epicId);
  const comments = useEpicComments(api, epic ?? null);
  const workspace = directory.workspace(workspaceId);
  const canEdit = workspace !== undefined && can(workspace.role, "epics", "edit");
  const tasks = epic ? epicTasks(epic, allTasks) : [];
  const reorderable = canEdit && epic?.status === "Open";
  const drag = useDragReorder({
    type: TASK_ID_DRAG_TYPE,
    disabled: !reorderable,
    onDrop: (taskId, target) => void saveTaskOrder(epicId, placeTask(tasks.map((task) => task.id), taskId, target)),
  });
  const back = hashFor({ kind: "workspace", id: workspaceId });

  if (epics === null) return <p className="empty">{error ?? "Loading…"}</p>;
  if (!epic) {
    return (
      <p className="empty">
        This {WORDS.epic} isn&apos;t here any more. <a href={back}>Back to {workspace?.name ?? "the Workspace"}</a>
      </p>
    );
  }

  const today = localToday();
  const summary = epicSummary(epic, tasks, allTasks, directory, today);
  const project = epic.projectId ? directory.project(epic.projectId) : undefined;
  const owner = people.find((person) => person.userId === epic.ownerUserId);
  const open = epic.status === "Open";
  // Into its Project, or for one across the Workspace, any of its Projects the person can add tasks to.
  const fromTask = epic.fromTaskId !== null;
  async function makeTaskAgain() {
    const task = await backToTask(epic!.id, "again");
    if (!task) return;
    await refresh();
    window.location.hash = project ? hashFor({ kind: "project", id: project.id }) : back;
    onOpenTask(task.id);
  }
  const makeTaskButton = (
    <button type="button" className="outline-button" onClick={() => void makeTaskAgain()}>
      Make it a task again
    </button>
  );
  const choices = deskTaskProjects({ kind: "workspace", id: workspaceId }, directory).filter((each) => !epic.projectId || each.id === epic.projectId);

  return (
    <div className="epic-page">
      <p className="breadcrumb">
        <a href={back}>{workspace?.name ?? "Workspace"}</a> / {project && <a href={hashFor({ kind: "project", id: project.id })}>{project.name}</a>}
        {project && " / "}{capitalized(WORDS.epic)}
      </p>
      <EpicHeader epic={epic} summary={summary} ownerName={owner ? memberName(owner) : "Someone"} projectName={project?.name ?? null} onOpenTask={onOpenTask}>
        {!open && epic.closedAt && <p className="hint">Closed {shortDate(epic.closedAt)}. It stays here to read.</p>}
        {summary.canClose && <p className="epic-suggest">Every task is done.{canEdit ? ` Close the ${WORDS.epic}?` : " An Owner or Manager can close it."}</p>}
        {canEdit && (
          <div className="epic-actions">
            {open ? (
              <button type="button" className={summary.canClose ? "primary" : "outline-button"} onClick={() => void update(epic.id, { status: "Closed" })}>
                Close {WORDS.epic}
              </button>
            ) : (
              <button type="button" className="outline-button" onClick={() => void update(epic.id, { status: "Open" })}>
                Reopen
              </button>
            )}
            {fromTask && makeTaskButton}
            <button type="button" className="link-button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((shown) => !shown)}>
              {capitalized(WORDS.epic)} settings
            </button>
          </div>
        )}
      </EpicHeader>
      {error && <p className="status error">{error}</p>}
      {settingsOpen && (
        <section className="dash-card" aria-label={`${capitalized(WORDS.epic)} settings`}>
          <EpicForm
            workspaceId={workspaceId}
            directory={directory}
            initial={epic}
            fixedPlace={fromTask ? "project" : undefined}
            submitLabel="Save"
            onSave={async (fields) => {
              const saved = await update(epic.id, fields);
              if (saved) setSettingsOpen(false);
              return saved;
            }}
            onCancel={() => setSettingsOpen(false)}
          />
          {fromTask && <p className="hint">This {WORDS.epic} came from a task. Deleting it deletes that task and its comments too. To keep them, make it a task again instead. {makeTaskButton}</p>}
          <ConfirmButton
            confirmLabel={[tasks.length ? `Delete it; ${counted(tasks.length)} stay in their project with no ${WORDS.epic}` : `Delete the ${WORDS.epic}`, fromTask && "the task it came from and its comments go too"].filter(Boolean).join(". ")}
            onConfirm={() =>
              void remove(epic.id).then((done) => {
                if (!done) return;
                void refresh();
                window.location.hash = project ? hashFor({ kind: "project", id: project.id }) : back;
              })
            }
          >
            Delete {WORDS.epic}
          </ConfirmButton>
        </section>
      )}
      <div className="task-list" {...drag.zone("epic")}>
        <TaskGroup
          name="Tasks"
          tasks={tasks}
          waitingOn={waitingLookup(allTasks, today)}
          directory={directory}
          today={today}
          selectedTaskId={selectedTaskId}
          onSelect={onOpenTask}
          onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
          onPriority={(taskId, importance) => void updateTask(taskId, { importance })}
          drag={reorderable ? { hook: drag, zone: "epic" } : undefined}
        />
        {tasks.length === 0 && <p className="empty">No tasks yet. Add one here, or pick this {WORDS.epic} in a task&apos;s details.</p>}
        {reorderable && tasks.length > 1 && <p className="hint">Drag a task to change the {WORDS.epic}&apos;s order; everyone sees the same order.</p>}
      </div>
      {open && <QuickAddTask choices={choices} fields={{ epicId: epic.id }} placeholder="What's a step toward this?" tasksState={tasksState} />}
      {comments && (
        <TaskComments
          calls={comments}
          comments={comments.comments}
          currentUserId={currentUserId}
          authorOf={(actorUserId) => commentAuthor(actorUserId, currentUserId, people)}
          onChanged={comments.reload}
          canMention
        />
      )}
      {comments?.error && <p className="status error">{comments.error}</p>}
    </div>
  );
}

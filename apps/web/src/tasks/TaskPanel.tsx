import {
  TASK_STATUSES,
  type Task,
  type TaskInput,
  type TaskStatus,
  type TaskUpdate,
} from "life-dashboard-shared-types";
import { useEffect, useState } from "react";
import { messageOf } from "life-dashboard-api-client";
import { useDesksOf, useTaskUpdates } from "life-dashboard-app-hooks";
import { MoneyField } from "../budget/MoneyField";
import { usePreview } from "../previews/Previews";
import { useProgramsOf } from "../budget/useProgramsOf";
import { EpicField } from "../epics/EpicField";
import { TurnIntoEpic } from "../epics/TurnIntoEpic";
import { api } from "../api";
import { pageIsVisible } from "../page-visible";
import { AssigneePicker } from "../projects/AssigneePicker";
import { InvolvedPicker } from "../projects/InvolvedPicker";
import { AgentBadge } from "./AgentBadge";
import { BlockerPicker } from "./BlockerPicker";
import { DateField } from "./DateField";
import {
  areaChoices,
  awaitingManager,
  commentAuthor,
  splitTaskLog,
  TASK_UPDATE_LABELS,
  deskSpacesOfProject,
  toggledArea,
  hasActiveAgent,
  involvedChoices,
  leadChoices,
  taskPeople,
  type TaskDirectory,
  type UndoOffer,
  timeAgo,
} from "life-dashboard-task-rules";
import { ImportanceSlider } from "./ImportanceSlider";
import { SubtaskEditor } from "./SubtaskEditor";
import { TaskComments, taskCommentCalls } from "./TaskComments";
import { useCurrentUserId } from "../auth/useCurrentUserId";
import { TaskTextField } from "./TaskTextField";
import { Heading } from "../layout/Heading";

interface TaskPanelProps {
  task: Task;
  /** Every task the user can see, for choosing what this one waits on. */
  tasks: Task[];
  directory: TaskDirectory;
  onMove: (taskId: string, status: TaskStatus) => void;
  /** Resolves once the save is done (or failed and shown). */
  onUpdate: (taskId: string, fields: TaskInput) => Promise<void>;
  /** Reloads the tasks after a change made here outside onUpdate, such as Undo on a logged change. */
  onRefresh: () => void;
  onClose: () => void;
  /** Offers Undo for a change made here outside onUpdate, such as turning it into an epic. */
  offerUndo: (offer: UndoOffer) => void;
}


/** A task's details, editable (its name and description in place), its comments, and its progress log from the dispatcher and agents. */
export function TaskPanel({
  task,
  tasks,
  directory,
  onMove,
  onUpdate,
  onRefresh,
  onClose,
  offerUndo,
}: TaskPanelProps) {
  const budgetOn = usePreview("budget");
  const sharedProject = directory.sharedProjectOf(task);
  // After someone asks @manager here, re-read until it answers.
  const [askedManagerAt, setAskedManagerAt] = useState<number | null>(null);
  const [log, setLog] = useState<TaskUpdate[]>([]);
  const { updates, error, reload } = useTaskUpdates(
    api,
    task.id,
    hasActiveAgent(task) || awaitingManager(askedManagerAt, log),
    sharedProject?.id,
    pageIsVisible,
  );
  useEffect(() => setLog(updates), [updates]);
  const { comments, progress } = splitTaskLog(updates);
  const currentUserId = useCurrentUserId();
  const members = sharedProject ? directory.membersOf(sharedProject.id) : [];
  const where = directory.filedUnder(task) || "Not sorted yet";
  const readOnly = !directory.canEdit(task);
  const programs = useProgramsOf(task.projectId);
  // A personal task can be in more Areas than its project's (AREAS.md, Tasks).
  const areas = areaChoices(task, directory);
  // The desks it can go on: its project's, and a shared project's Workspace's (DESKS.md).
  const desks = useDesksOf(api, deskSpacesOfProject(task.projectId, directory));
  const [undoError, setUndoError] = useState<string | null>(null);

  async function undoChange(updateId: string) {
    try {
      await api.undoTaskChange(task.id, updateId, sharedProject?.id);
      setUndoError(null);
      void reload();
      onRefresh();
    } catch (undoFailure) {
      setUndoError(`Couldn't undo that: ${messageOf(undoFailure)}`);
    }
  }

  return (
    <aside className="task-panel" aria-label="Task details">
      <header>
        <Heading level={2}>{readOnly ? task.name : <TaskTextField label="Task name" value={task.name} onSave={(name) => name && onUpdate(task.id, { name })} />}</Heading>
        <button
          type="button"
          className="quiet"
          onClick={onClose}
          aria-label="Close"
        >
          ×
        </button>
      </header>
      {readOnly ? (
        task.description && <p className="description">{task.description}</p>
      ) : (
        <TaskTextField label="Description" value={task.description} multiline placeholder="Add a description" onSave={(description) => onUpdate(task.id, { description })} />
      )}
      {readOnly && (
        <p className="hint">
          You can see this project's tasks but not change them.
        </p>
      )}

      <fieldset className="task-fields" disabled={readOnly}>
        <dl className="facts">
          <dt>Status</dt>
          <dd>
            <select
              value={task.status}
              onChange={(event) =>
                onMove(task.id, event.target.value as TaskStatus)
              }
            >
              {TASK_STATUSES.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </dd>
          <dt>Filed under</dt>
          <dd>{where}</dd>
          {areas.length > 0 && (
            <>
              <dt>Areas</dt>
              <dd>
                <div className="limit-picker-list task-areas">
                  {areas.map((area) => (
                    <label key={area.id}>
                      <input type="checkbox" checked={area.on} disabled={area.from !== null} onChange={() => onUpdate(task.id, toggledArea(task, area.id))} /> {area.name}
                      {area.from && <span className="hint"> · with {area.from}</span>}
                    </label>
                  ))}
                </div>
              </dd>
            </>
          )}
          {sharedProject && (
            <>
              <dt>Lead</dt>
              <dd>
                <AssigneePicker
                  label="Lead"
                  choices={leadChoices(members, task.involvedUserIds)}
                  value={task.assignedToUserId}
                  disabled={readOnly}
                  onChange={(assignedToUserId) => onUpdate(task.id, { assignedToUserId })}
                />
              </dd>
              <dt>Involved</dt>
              <dd>
                <InvolvedPicker
                  involved={(taskPeople(task, directory) ?? []).filter((person) => !person.lead)}
                  choices={involvedChoices(members, task.assignedToUserId, task.involvedUserIds)}
                  disabled={readOnly}
                  onChange={(involvedUserIds) => onUpdate(task.id, { involvedUserIds })}
                />
              </dd>
            </>
          )}
          {directory.priorityName(task) && (
            <>
              <dt>Ladder level</dt>
              <dd>{directory.priorityName(task)}</dd>
            </>
          )}
          <dt>Priority</dt>
          <dd>
            <ImportanceSlider
              label="Priority within its project"
              value={task.importance}
              onChange={(importance) => onUpdate(task.id, { importance })}
            />
          </dd>
          <dt>Start</dt>
          <dd>
            <DateField label="Start date" value={task.startDate} disabled={readOnly} onChange={(startDate) => onUpdate(task.id, { startDate })} />
          </dd>
          <dt>Waits on</dt>
          <dd>
            <BlockerPicker
              candidates={tasks.filter(
                (other) =>
                  !other.completed &&
                  other.id !== task.id &&
                  directory.canWaitOn(task, other),
              )}
              tasks={tasks}
              value={task.blockedByTaskIds}
              onChange={(blockedByTaskIds) =>
                onUpdate(task.id, { blockedByTaskIds })
              }
            />
          </dd>
          <dt>Deadline</dt>
          <dd>
            <DateField label="Deadline" value={task.deadline?.slice(0, 10) ?? null} disabled={readOnly} onChange={(deadline) => onUpdate(task.id, { deadline })} />
          </dd>
          {programs.length > 0 && (
            <>
              <dt>Program</dt>
              <dd>
                <select
                  aria-label="Program"
                  value={task.programId ?? ""}
                  onChange={(event) =>
                    onUpdate(task.id, { programId: event.target.value || null })
                  }
                >
                  <option value="">None</option>
                  {programs.map((program) => (
                    <option key={program.id} value={program.id}>
                      {program.cells.name}
                    </option>
                  ))}
                </select>
              </dd>
            </>
          )}
          {desks.length > 0 && (
            <>
              <dt>Desk</dt>
              <dd>
                <select
                  aria-label="Desk"
                  value={task.deskId ?? ""}
                  disabled={readOnly}
                  onChange={(event) =>
                    onUpdate(task.id, { deskId: event.target.value || null })
                  }
                >
                  <option value="">None</option>
                  {desks.map((desk) => (
                    <option key={desk.id} value={desk.id}>
                      {desk.name}
                    </option>
                  ))}
                </select>
              </dd>
            </>
          )}
          {sharedProject?.workspaceId && <EpicField task={task} workspaceId={sharedProject.workspaceId} readOnly={readOnly} onChange={(epicId) => void onUpdate(task.id, { epicId }).then(reload)} />}
          {task.agentState && (
            <>
              <dt>Agent</dt>
              <dd>
                <AgentBadge state={task.agentState} />
                {task.agentClaimedBy && ` on ${task.agentClaimedBy}`}
                {task.agentHeartbeatAt &&
                  hasActiveAgent(task) &&
                  `, last seen ${timeAgo(task.agentHeartbeatAt)}`}
              </dd>
            </>
          )}
        </dl>

        <Heading level={3}>Subtasks</Heading>
        <SubtaskEditor
          subtasks={task.subtasks}
          onChange={(subtasks) => onUpdate(task.id, { subtasks })}
        />
      </fieldset>
      {/* Costs are part of the budget, outside the task's own fields: Finance changes them on tasks it only views (PERMISSIONS.md). */}
      {budgetOn && directory.may(task, "budget", "view") && (
        <dl className="facts">
          <dt>Estimated cost</dt>
          <dd>
            {task.costUnknown ? (
              <span className="hint">Unknown, asked in Open questions</span>
            ) : (
              <MoneyField
                label="Estimated cost"
                value={task.estimatedCost}
                disabled={!directory.may(task, "budget", "edit")}
                onCommit={(estimatedCost) => onUpdate(task.id, { estimatedCost, costUnknown: false })}
              />
            )}
            {directory.may(task, "budget", "edit") && (
              <label className="cost-unknown">
                <input
                  type="checkbox"
                  checked={task.costUnknown}
                  onChange={(event) => onUpdate(task.id, event.target.checked ? { costUnknown: true, estimatedCost: null } : { costUnknown: false })}
                />
                Unknown
              </label>
            )}
          </dd>
          <dt>Actual cost</dt>
          <dd>
            <MoneyField
              label="Actual cost"
              value={task.actualCost}
              disabled={!directory.may(task, "budget", "edit")}
              onCommit={(actualCost) => onUpdate(task.id, { actualCost })}
            />
          </dd>
        </dl>
      )}

      {sharedProject?.workspaceId && task.projectId && (
        <TurnIntoEpic task={{ ...task, projectId: task.projectId }} workspaceId={sharedProject.workspaceId} currentUserId={currentUserId} directory={directory} onRefresh={onRefresh} offerUndo={offerUndo} />
      )}

      <TaskComments
        calls={taskCommentCalls(task.id, sharedProject?.id)}
        comments={comments}
        currentUserId={currentUserId}
        authorOf={(actorUserId) => commentAuthor(actorUserId, currentUserId, members)}
        onChanged={reload}
        canMention={Boolean(sharedProject)}
        onAskedManager={() => setAskedManagerAt(Date.now())}
      />

      <Heading level={3}>Progress</Heading>
      {(error ?? undoError) && <p className="status error">{error ?? undoError}</p>}
      {progress.length === 0 && !error && (
        <p className="empty">No progress yet.</p>
      )}
      <ol className="updates">
        {progress.map((update) => (
          <li key={update.id} className={`update update-${update.kind}`}>
            <span className="update-when">
              {update.kind !== "progress" && (
                <strong>
                  {TASK_UPDATE_LABELS[update.kind]} ·{" "}
                </strong>
              )}
              {timeAgo(update.createdAt)}
            </span>
            <p>
              {update.text}
              {update.change?.undone && <span className="hint"> · Undone</span>}
              {update.change && !update.change.undone && !readOnly && (
                <>
                  {" "}
                  <button type="button" className="link-button" onClick={() => void undoChange(update.id)}>
                    Undo
                  </button>
                </>
              )}
            </p>
          </li>
        ))}
      </ol>
    </aside>
  );
}

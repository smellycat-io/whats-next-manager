import {
  TASK_STATUSES,
  type Task,
  type TaskInput,
  type TaskStatus,
  type TaskUpdate,
  type TaskUpdateKind,
} from "life-dashboard-shared-types";
import { useEffect, useState } from "react";
import { MoneyField } from "../budget/MoneyField";
import { usePreview } from "../previews/Previews";
import { useProgramsOf } from "../budget/useProgramsOf";
import { useDesksOf } from "../desks/useDesksOf";
import { AssigneePicker } from "../projects/AssigneePicker";
import { InvolvedPicker } from "../projects/InvolvedPicker";
import { AgentBadge } from "./AgentBadge";
import { BlockerPicker } from "./BlockerPicker";
import {
  areaChoices,
  awaitingManager,
  commentAuthor,
  splitTaskLog,
  deskSpacesOfProject,
  toggledArea,
  hasActiveAgent,
  involvedChoices,
  leadChoices,
  taskPeople,
  type TaskDirectory,
  timeAgo,
} from "life-dashboard-task-rules";
import { ImportanceSlider } from "./ImportanceSlider";
import { SubtaskEditor } from "./SubtaskEditor";
import { TaskComments } from "./TaskComments";
import { useCurrentUserId } from "../auth/useCurrentUserId";
import { TaskTextField } from "./TaskTextField";
import { useTaskUpdates } from "./useTaskUpdates";
import { Heading } from "../layout/Heading";

interface TaskPanelProps {
  task: Task;
  /** Every task the user can see, for choosing what this one waits on. */
  tasks: Task[];
  directory: TaskDirectory;
  onMove: (taskId: string, status: TaskStatus) => void;
  onUpdate: (taskId: string, fields: TaskInput) => void;
  onClose: () => void;
}

/** What a progress entry is, when it isn't plain progress; "Report" is a desk report attached to it (DESKS.md). */
const UPDATE_LABELS: Record<TaskUpdateKind, string> = { progress: "Progress", result: "Result", error: "Error", report: "Report", comment: "Comment" };

/** A task's details, editable (its name and description in place), its comments, and its progress log from the dispatcher and agents. */
export function TaskPanel({
  task,
  tasks,
  directory,
  onMove,
  onUpdate,
  onClose,
}: TaskPanelProps) {
  const budgetOn = usePreview("budget");
  const sharedProject = directory.sharedProjectOf(task);
  // After someone asks @manager here, re-read until it answers.
  const [askedManagerAt, setAskedManagerAt] = useState<number | null>(null);
  const [log, setLog] = useState<TaskUpdate[]>([]);
  const { updates, error, reload } = useTaskUpdates(
    task.id,
    hasActiveAgent(task) || awaitingManager(askedManagerAt, log),
    sharedProject?.id,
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
  const desks = useDesksOf(deskSpacesOfProject(task.projectId, directory));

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
            <input
              type="date"
              aria-label="Start date"
              value={task.startDate ?? ""}
              onChange={(event) =>
                onUpdate(task.id, { startDate: event.target.value || null })
              }
            />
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
            <input
              type="date"
              aria-label="Deadline"
              value={task.deadline?.slice(0, 10) ?? ""}
              onChange={(event) =>
                onUpdate(task.id, { deadline: event.target.value || null })
              }
            />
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

      <TaskComments
        taskId={task.id}
        sharedProjectId={sharedProject?.id}
        comments={comments}
        currentUserId={currentUserId}
        authorOf={(actorUserId) => commentAuthor(actorUserId, currentUserId, members)}
        onChanged={reload}
        canMention={Boolean(sharedProject)}
        onAskedManager={() => setAskedManagerAt(Date.now())}
      />

      <Heading level={3}>Progress</Heading>
      {error && <p className="status error">{error}</p>}
      {progress.length === 0 && !error && (
        <p className="empty">No progress yet.</p>
      )}
      <ol className="updates">
        {progress.map((update) => (
          <li key={update.id} className={`update update-${update.kind}`}>
            <span className="update-when">
              {update.kind !== "progress" && (
                <strong>
                  {UPDATE_LABELS[update.kind]} ·{" "}
                </strong>
              )}
              {timeAgo(update.createdAt)}
            </span>
            <p>{update.text}</p>
          </li>
        ))}
      </ol>
    </aside>
  );
}

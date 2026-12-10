import { TASK_STATUSES, type Task, type TaskInput, type TaskStatus } from "life-dashboard-shared-types";
import { AssigneePicker } from "../projects/AssigneePicker";
import { AgentBadge } from "./AgentBadge";
import { BlockerPicker } from "./BlockerPicker";
import type { TaskDirectory } from "./directory";
import { ImportanceSlider } from "./ImportanceSlider";
import { hasActiveAgent } from "./ordering";
import { SubtaskEditor } from "./SubtaskEditor";
import { timeAgo } from "./time";
import { useTaskUpdates } from "./useTaskUpdates";

interface TaskPanelProps {
  task: Task;
  /** Every task the user can see, for choosing what this one waits on. */
  tasks: Task[];
  directory: TaskDirectory;
  onMove: (taskId: string, status: TaskStatus) => void;
  onUpdate: (taskId: string, fields: TaskInput) => void;
  onClose: () => void;
}

/** A task's details, editable, and its progress log from the dispatcher and agents. */
export function TaskPanel({ task, tasks, directory, onMove, onUpdate, onClose }: TaskPanelProps) {
  const sharedProject = directory.sharedProjectOf(task);
  const { updates, error } = useTaskUpdates(task.id, hasActiveAgent(task), sharedProject?.id);
  const where = [directory.projectName(task), ...directory.areaNames(task)].filter(Boolean).join(" · ") || "Not sorted yet";
  // A viewer sees a shared Project's tasks but can't change them.
  const readOnly = sharedProject?.role === "viewer";

  return (
    <aside className="task-panel" aria-label="Task details">
      <header>
        <h2>{task.name}</h2>
        <button type="button" className="quiet" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {task.description && <p className="description">{task.description}</p>}
      {readOnly && <p className="hint">You can see this project's tasks but not change them.</p>}

      <fieldset className="task-fields" disabled={readOnly}>
      <dl className="facts">
        <dt>Status</dt>
        <dd>
          <select value={task.status} onChange={(event) => onMove(task.id, event.target.value as TaskStatus)}>
            {TASK_STATUSES.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </dd>
        <dt>Filed under</dt>
        <dd>{where}</dd>
        {sharedProject && (
          <>
            <dt>Assigned to</dt>
            <dd>
              <AssigneePicker
                label="Assigned to"
                members={directory.membersOf(sharedProject.id)}
                value={task.assignedToUserId}
                onChange={(assignedToUserId) => onUpdate(task.id, { assignedToUserId })}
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
            onChange={(event) => onUpdate(task.id, { startDate: event.target.value || null })}
          />
        </dd>
        <dt>Waits on</dt>
        <dd>
          <BlockerPicker
            candidates={tasks.filter((other) => !other.completed && other.id !== task.id && directory.canWaitOn(task, other))}
            tasks={tasks}
            value={task.blockedByTaskIds}
            onChange={(blockedByTaskIds) => onUpdate(task.id, { blockedByTaskIds })}
          />
        </dd>
        <dt>Deadline</dt>
        <dd>
          <input
            type="date"
            aria-label="Deadline"
            value={task.deadline?.slice(0, 10) ?? ""}
            onChange={(event) => onUpdate(task.id, { deadline: event.target.value || null })}
          />
        </dd>
        {task.agentState && (
          <>
            <dt>Agent</dt>
            <dd>
              <AgentBadge state={task.agentState} />
              {task.agentClaimedBy && ` on ${task.agentClaimedBy}`}
              {task.agentHeartbeatAt && hasActiveAgent(task) && `, last seen ${timeAgo(task.agentHeartbeatAt)}`}
            </dd>
          </>
        )}
      </dl>

      <h3>Subtasks</h3>
      <SubtaskEditor subtasks={task.subtasks} onChange={(subtasks) => onUpdate(task.id, { subtasks })} />
      </fieldset>

      <h3>Progress</h3>
      {error && <p className="status error">{error}</p>}
      {updates.length === 0 && !error && <p className="empty">No progress yet.</p>}
      <ol className="updates">
        {updates.map((update) => (
          <li key={update.id} className={`update update-${update.kind}`}>
            <span className="update-when">
              {update.kind !== "progress" && <strong>{update.kind === "result" ? "Result" : "Error"} · </strong>}
              {timeAgo(update.createdAt)}
            </span>
            <p>{update.text}</p>
          </li>
        ))}
      </ol>
    </aside>
  );
}

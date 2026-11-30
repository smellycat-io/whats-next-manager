import { TASK_STATUSES, type Task, type TaskStatus } from "life-dashboard-shared-types";
import { AgentBadge } from "./AgentBadge";
import type { TaskDirectory } from "./directory";
import { hasActiveAgent } from "./ordering";
import { timeAgo } from "./time";
import { useTaskUpdates } from "./useTaskUpdates";

interface TaskPanelProps {
  task: Task;
  directory: TaskDirectory;
  onMove: (taskId: string, status: TaskStatus) => void;
  onClose: () => void;
}

/** A task's details and its progress log from the dispatcher and agents. */
export function TaskPanel({ task, directory, onMove, onClose }: TaskPanelProps) {
  const { updates, error } = useTaskUpdates(task.id, hasActiveAgent(task));
  const where = [directory.projectName(task), ...directory.areaNames(task)].filter(Boolean).join(" · ") || "Not sorted yet";

  return (
    <aside className="task-panel" aria-label="Task details">
      <header>
        <h2>{task.name}</h2>
        <button type="button" className="quiet" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      {task.description && <p className="description">{task.description}</p>}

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
        {directory.priorityName(task) && (
          <>
            <dt>Priority</dt>
            <dd>{directory.priorityName(task)}</dd>
          </>
        )}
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

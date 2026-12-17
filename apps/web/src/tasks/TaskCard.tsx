import type { DragEvent } from "react";
import type { Task } from "life-dashboard-shared-types";
import { AgentBadge } from "./AgentBadge";
import { dueLabel, isWaiting, localToday, type TaskDirectory, type Waiting } from "life-dashboard-task-rules";

export const TASK_ID_DRAG_TYPE = "application/x-task-id";

interface TaskCardProps {
  task: Task;
  directory: TaskDirectory;
  /** What it waits on before it can start; shown, and the card dimmed, until then. */
  waiting: Waiting;
  selected: boolean;
  onSelect: (taskId: string) => void;
  /** Lets the card be dragged between Kanban columns. */
  draggable?: boolean;
  /** Shows a button that marks the task done in one click, when the user can change it. */
  onComplete?: (taskId: string) => void;
  /** Shows its status; off in Kanban, where the column already says it. */
  showStatus?: boolean;
}

/** "In Progress" → "in-progress", for the status badge's color. */
const statusClass = (status: string) => status.toLowerCase().replace(/\s+/g, "-");

/** One task in the List or Kanban view; clicking it opens its details. */
export function TaskCard({ task, directory, waiting, selected, onSelect, draggable = false, onComplete, showStatus = true }: TaskCardProps) {
  const where = directory.filedUnder(task);
  const due = task.deadline ? dueLabel(task.deadline, localToday(), task.completed) : null;
  const priority = directory.priorityName(task);
  const assignee = directory.assigneeName(task);

  function startDrag(event: DragEvent) {
    event.dataTransfer.setData(TASK_ID_DRAG_TYPE, task.id);
    event.dataTransfer.effectAllowed = "move";
  }

  const card = (
    <button
      type="button"
      className={`task-card${selected ? " selected" : ""}${task.completed ? " completed" : ""}${isWaiting(waiting) ? " waiting" : ""}`}
      onClick={() => onSelect(task.id)}
      draggable={draggable}
      onDragStart={draggable ? startDrag : undefined}
    >
      <span className="task-name">{task.name}</span>
      <span className="task-meta">
        {showStatus && <span className={`badge status ${statusClass(task.status)}`}>{task.status}</span>}
        {due && <span className={`badge due ${due.urgency}`}>{due.label}</span>}
        {priority && <span className="badge">{priority}</span>}
        {task.importance !== null && (
          <span className="badge" title="Priority within its project">
            P{task.importance}
          </span>
        )}
        {waiting.startsOn && <span className="badge waiting-on">Starts {waiting.startsOn}</span>}
        {waiting.blockers.length > 0 && (
          <span className="badge waiting-on" title={waiting.blockers.map((blocker) => blocker.name).join(", ")}>
            Waiting on {waiting.blockers.length === 1 ? waiting.blockers[0].name : `${waiting.blockers.length} tasks`}
          </span>
        )}
        {assignee && (
          <span className={`badge assignee${assignee === "Unassigned" ? " none" : ""}`} title="Assigned to">
            {assignee}
          </span>
        )}
        {task.subtasks.length > 0 && (
          <span className="badge">
            {task.subtasks.filter((subtask) => subtask.completed).length}/{task.subtasks.length} subtasks
          </span>
        )}
        <AgentBadge state={task.agentState} />
      </span>
      {where && <span className="task-where">{where}</span>}
    </button>
  );
  if (!onComplete || task.completed || !directory.canEdit(task)) return card;

  return (
    <div className="task-item">
      <button
        type="button"
        className="complete-button"
        aria-label={`Mark "${task.name}" done`}
        title="Mark done"
        onClick={() => onComplete(task.id)}
      />
      {card}
    </div>
  );
}

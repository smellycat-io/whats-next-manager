import type { DragEvent, ReactNode } from "react";
import { IMPORTANCE_MAX, IMPORTANCE_MIN, type Task } from "life-dashboard-shared-types";
import { deadlineChip, isWaiting, personInitial, taskWhere, type TaskDirectory, type Waiting } from "life-dashboard-task-rules";
import { AgentBadge } from "./AgentBadge";
import { useDeskNames } from "../desks/useDesksOf";

export const TASK_ID_DRAG_TYPE = "application/x-task-id";

const PRIORITIES = Array.from({ length: IMPORTANCE_MAX - IMPORTANCE_MIN + 1 }, (_, index) => IMPORTANCE_MIN + index);

interface TaskCardProps {
  task: Task;
  directory: TaskDirectory;
  today: string;
  /** What it waits on before it can start; shown, and the card dimmed, until then. */
  waiting: Waiting;
  selected: boolean;
  onSelect: (taskId: string) => void;
  /** Sets its priority from the row (P1 to P10, or none). */
  onPriority: (taskId: string, importance: number | null) => void;
  /** A List row, or a Kanban card that can be dragged between columns. */
  layout: "row" | "card";
  /** Shows a done circle that marks the task done in one click, when the user can change it. */
  onComplete?: (taskId: string) => void;
  /** A warning under its name, such as the Deadlines view's "Due after this deadline". */
  note?: { tone: "late" | "undated" | "attached"; label: string } | null;
  /** Controls after its priority, such as Unlink. */
  actions?: ReactNode;
}

/**
 * One task in List or Kanban (ARCHITECTURE.md, To-Dos view switcher): done circle,
 * name, where it lives, a deadline chip, its person's initial and a
 * priority picker. Clicking the name opens its details.
 */
export function TaskCard({ task, directory, today, waiting, selected, onSelect, onPriority, layout, onComplete, note, actions }: TaskCardProps) {
  const deskNames = useDeskNames();
  const canEdit = directory.canEdit(task);
  const chip = deadlineChip(task, today);
  const initial = personInitial(task, directory);
  const person = directory.assigneeName(task);

  function startDrag(event: DragEvent) {
    event.dataTransfer.setData(TASK_ID_DRAG_TYPE, task.id);
    event.dataTransfer.effectAllowed = "move";
  }

  return (
    <div
      className={`task-item ${layout}${selected ? " selected" : ""}${task.completed ? " completed" : ""}${isWaiting(waiting) ? " waiting" : ""}`}
      draggable={layout === "card"}
      onDragStart={layout === "card" ? startDrag : undefined}
    >
      {onComplete && !task.completed && canEdit && (
        <button type="button" className="complete-button" aria-label={`Mark "${task.name}" done`} title="Mark done" onClick={() => onComplete(task.id)} />
      )}
      <button type="button" className="task-main" onClick={() => onSelect(task.id)}>
        <span className="task-name">{task.name}</span>
        <span className="task-where">{taskWhere(task, directory, deskNames)}</span>
        {note && <span className={`task-note ${note.tone}`}>{note.label}</span>}
        <span className="task-meta">
          {waiting.startsOn && <span className="badge waiting-on">Starts {waiting.startsOn}</span>}
          {waiting.blockers.length > 0 && (
            <span className="badge waiting-on" title={waiting.blockers.map((blocker) => blocker.name).join(", ")}>
              Waiting on {waiting.blockers.length === 1 ? waiting.blockers[0].name : `${waiting.blockers.length} tasks`}
            </span>
          )}
          {task.subtasks.length > 0 && (
            <span className="badge">
              {task.subtasks.filter((subtask) => subtask.completed).length}/{task.subtasks.length} subtasks
            </span>
          )}
          <AgentBadge state={task.agentState} />
        </span>
      </button>
      <span className="task-side">
        <span className={`badge due ${chip.tone}`}>{chip.label}</span>
        {initial && (
          <span className={`initial${initial === "–" ? " none" : ""}`} title={person === "Unassigned" ? "Nobody yet" : (person ?? undefined)}>
            {initial}
          </span>
        )}
        <select
          className="priority-picker"
          aria-label={`Priority for ${task.name}`}
          value={task.importance ?? ""}
          disabled={!canEdit || task.completed}
          onChange={(event) => onPriority(task.id, event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">–</option>
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              P{priority}
            </option>
          ))}
        </select>
        {actions}
      </span>
    </div>
  );
}

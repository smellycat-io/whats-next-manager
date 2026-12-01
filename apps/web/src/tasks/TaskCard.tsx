import type { DragEvent } from "react";
import type { Task } from "life-dashboard-shared-types";
import { AgentBadge } from "./AgentBadge";
import type { TaskDirectory } from "./directory";

export const TASK_ID_DRAG_TYPE = "application/x-task-id";

interface TaskCardProps {
  task: Task;
  directory: TaskDirectory;
  selected: boolean;
  onSelect: (taskId: string) => void;
  /** Lets the card be dragged between Kanban columns. */
  draggable?: boolean;
}

/** One task in the List or Kanban view; clicking it opens its details. */
export function TaskCard({ task, directory, selected, onSelect, draggable = false }: TaskCardProps) {
  const where = [directory.projectName(task), ...directory.areaNames(task)].filter(Boolean).join(" · ");
  const priority = directory.priorityName(task);

  function startDrag(event: DragEvent) {
    event.dataTransfer.setData(TASK_ID_DRAG_TYPE, task.id);
    event.dataTransfer.effectAllowed = "move";
  }

  return (
    <button
      type="button"
      className={`task-card${selected ? " selected" : ""}${task.completed ? " completed" : ""}`}
      onClick={() => onSelect(task.id)}
      draggable={draggable}
      onDragStart={draggable ? startDrag : undefined}
    >
      <span className="task-name">{task.name}</span>
      <span className="task-meta">
        {priority && <span className="badge">{priority}</span>}
        {task.importance !== null && (
          <span className="badge" title="Priority within its project">
            P{task.importance}
          </span>
        )}
        {task.deadline && <span className="badge">Due {task.deadline.slice(0, 10)}</span>}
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
}

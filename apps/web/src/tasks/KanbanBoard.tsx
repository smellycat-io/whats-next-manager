import { useState, type DragEvent } from "react";
import { TASK_STATUSES, type Task, type TaskStatus } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";
import { groupByStatus } from "./ordering";
import { waitingLookup } from "./availability";
import { TASK_ID_DRAG_TYPE, TaskCard } from "./TaskCard";

interface KanbanBoardProps {
  tasks: Task[];
  directory: TaskDirectory;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onMove: (taskId: string, status: TaskStatus) => void;
}

/** One column per status; drag a card to another column to change its status. */
export function KanbanBoard({ tasks, directory, selectedTaskId, onSelect, onMove }: KanbanBoardProps) {
  const columns = groupByStatus(tasks, directory);
  const waitingOn = waitingLookup(tasks);
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);

  function allowDrop(event: DragEvent, status: TaskStatus) {
    if (!event.dataTransfer.types.includes(TASK_ID_DRAG_TYPE)) return;
    event.preventDefault();
    setDropTarget(status);
  }

  function drop(event: DragEvent, status: TaskStatus) {
    event.preventDefault();
    setDropTarget(null);
    const taskId = event.dataTransfer.getData(TASK_ID_DRAG_TYPE);
    const task = tasks.find((candidate) => candidate.id === taskId);
    if (task && task.status !== status) onMove(taskId, status);
  }

  return (
    <div className="kanban">
      {TASK_STATUSES.map((status) => (
        <section
          key={status}
          className={`kanban-column${dropTarget === status ? " drop-target" : ""}`}
          onDragOver={(event) => allowDrop(event, status)}
          onDragLeave={() => setDropTarget(null)}
          onDrop={(event) => drop(event, status)}
        >
          <h2>
            {status} <span className="count">{columns[status].length}</span>
          </h2>
          {columns[status].map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              directory={directory}
              waiting={waitingOn(task)}
              selected={task.id === selectedTaskId}
              onSelect={onSelect}
              draggable
            />
          ))}
        </section>
      ))}
    </div>
  );
}

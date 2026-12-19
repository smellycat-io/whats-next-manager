import { useState, type DragEvent } from "react";
import { TASK_STATUSES, type Task, type TaskStatus } from "life-dashboard-shared-types";
import { recentlyDone, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { TASK_ID_DRAG_TYPE, TaskCard } from "./TaskCard";
import { Heading } from "../layout/Heading";

interface KanbanBoardProps {
  /** Tasks, already narrowed and sorted. */
  tasks: Task[];
  directory: TaskDirectory;
  today: string;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onMove: (taskId: string, status: TaskStatus) => void;
  onPriority: (taskId: string, importance: number | null) => void;
  onOpenArchive: () => void;
}

/**
 * One column per status; drag a card to another column to change its
 * status. Done holds what was finished in the last two weeks.
 */
export function KanbanBoard({ tasks, directory, today, selectedTaskId, onSelect, onMove, onPriority, onOpenArchive }: KanbanBoardProps) {
  const waitingOn = waitingLookup(tasks);
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);
  const done = recentlyDone(
    tasks.filter((task) => task.status === "Done"),
    today,
  );
  const columnOf = (status: TaskStatus) => (status === "Done" ? done.recent : tasks.filter((task) => task.status === status));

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
    <>
      <div className="kanban">
        {TASK_STATUSES.map((status) => (
          <section
            key={status}
            className={`kanban-column${dropTarget === status ? " drop-target" : ""}`}
            aria-label={status}
            onDragOver={(event) => allowDrop(event, status)}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(event) => drop(event, status)}
          >
            <Heading level={2}>
              {status} <span className="count">{columnOf(status).length}</span>
            </Heading>
            {columnOf(status).map((task) => (
              <TaskCard
                key={task.id}
                layout="card"
                task={task}
                directory={directory}
                today={today}
                waiting={waitingOn(task)}
                selected={task.id === selectedTaskId}
                onSelect={onSelect}
                onPriority={onPriority}
              />
            ))}
            {status === "Done" && (
              <p className="hint">
                Finished in the last 2 weeks
                <br />
                <button type="button" className="link-button" onClick={onOpenArchive}>
                  Archive{done.older > 0 && ` · ${done.older} older`}
                </button>
              </p>
            )}
          </section>
        ))}
      </div>
      <p className="hint">Drag a card to change its status.</p>
    </>
  );
}

import type { ReactNode } from "react";
import { TASK_STATUSES, type Task, type TaskStatus } from "life-dashboard-shared-types";
import { type DropTarget, recentlyDone, recentSince, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { useDragReorder } from "../layout/useDragReorder";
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
  /** Given, a card dropped next to another takes that place in the order (and its column's status). */
  onReorder?: (taskId: string, target: DropTarget) => void;
  onPriority: (taskId: string, importance: number | null) => void;
  onOpenArchive: () => void;
  /** A Workspace Project's sprint board (LIST.md, Kanban): no Backlog column, Done from the sprint's first day, the team's order, and the sprint's backlog and open questions under it. */
  sprint?: {
    doneSince: string;
    footer: ReactNode;
    /** A card dropped on another column of a sprint board: one save of status, place and spot; false for Done (LIST.md, Kanban). */
    onDropCard: (taskId: string, status: TaskStatus, target: DropTarget) => boolean;
  };
}

/**
 * One column per status; drag a card to another column to change its
 * status (its priority stays), or up and down a column to reorder it.
 * Done holds what was finished in the last two weeks, or this sprint.
 */
export function KanbanBoard({ tasks, directory, today, selectedTaskId, onSelect, onMove, onReorder, onPriority, onOpenArchive, sprint }: KanbanBoardProps) {
  const waitingOn = waitingLookup(tasks);
  const statuses = sprint ? TASK_STATUSES.filter((status) => status !== "Backlog") : TASK_STATUSES;
  const done = recentlyDone(
    tasks.filter((task) => task.status === "Done"),
    sprint?.doneSince ?? recentSince(today),
    today,
  );
  const columnOf = (status: TaskStatus) => (status === "Done" ? done.recent : tasks.filter((task) => task.status === status));

  // Dropped on a card, it goes next to it; on a column's empty space, after its last card.
  const drag = useDragReorder({
    type: TASK_ID_DRAG_TYPE,
    onDrop(taskId, target, zone) {
      const status = zone as TaskStatus;
      const last = columnOf(status).filter((task) => task.id !== taskId).at(-1);
      const spot = target ?? (last ? { after: last.id } : null);
      // A card from another column, or from the sprint's backlog below, changes status; Done keeps no order.
      if (tasks.find((task) => task.id === taskId)?.status === status) onReorder?.(taskId, spot);
      else if (sprint) {
        if (!sprint.onDropCard(taskId, status, spot)) onMove(taskId, status);
      } else {
        onMove(taskId, status);
        if (status !== "Done") onReorder?.(taskId, spot);
      }
    },
  });

  return (
    <>
      <div className="kanban">
        {statuses.map((status) => (
          <section
            key={status}
            className={`kanban-column${drag.overZone === status ? " drop-target" : ""}`}
            aria-label={status}
            {...drag.zone(status)}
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
                drag={drag.item(task.id, status)}
                onSelect={onSelect}
                onPriority={onPriority}
              />
            ))}
            {status === "Done" && (
              <p className="hint">
                {sprint ? "Done this sprint" : "Finished in the last 2 weeks"}
                <br />
                <button type="button" className="link-button" onClick={onOpenArchive}>
                  Archive{done.older > 0 && ` · ${done.older} older`}
                </button>
              </p>
            )}
          </section>
        ))}
      </div>
      {sprint?.footer}
      <p className="hint">
        Drag a card to another column to change its status
        {onReorder ? (sprint ? ", or up and down to change the team's order (everyone sees it)" : ", or up and down to put it in your own order (only you see it)") : ""}.
      </p>
    </>
  );
}

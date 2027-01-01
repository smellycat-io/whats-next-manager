import type { ReactNode } from "react";
import type { Task, Epic } from "life-dashboard-shared-types";
import { type DropTarget, groupTasks, type TaskDirectory, type TaskGrouping, type Waiting, waitingLookup, groupByEpic } from "life-dashboard-task-rules";
import { useDeskNames } from "life-dashboard-app-hooks";
import { useDragReorder } from "../layout/useDragReorder";
import { TASK_ID_DRAG_TYPE, TaskCard, type TaskCardProps } from "./TaskCard";
import { Heading } from "../layout/Heading";

export interface TaskRowsProps {
  directory: TaskDirectory;
  today: string;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  /** Given, open rows have a Mark done button. */
  onComplete?: (taskId: string) => void;
  onPriority: (taskId: string, importance: number | null) => void;
}

interface TaskGroupProps extends TaskRowsProps {
  name: string;
  tasks: Task[];
  waitingOn: (task: Task) => Waiting;
  /** From useDragReorder, where its rows can be reordered; `zone` names this box. */
  drag?: { hook: ReturnType<typeof useDragReorder>; zone: string };
  /** Shown in place of the task count, such as "3 open · 2 done". */
  count?: ReactNode;
  /** Given, the box collapses: its heading opens and closes it. */
  collapse?: { open: boolean; onToggle: () => void };
  /** More on each row: a note under its name, controls at its end. */
  rowExtras?: (task: Task) => Pick<TaskCardProps, "note" | "actions">;
  /** Above its rows, such as a sprint's goal and open questions. */
  intro?: ReactNode;
  /** Below its rows, such as a sprint's backlog. */
  children?: ReactNode;
  className?: string;
}

/** One List box: its name and count, then its tasks as rows. */
export function TaskGroup({ name, tasks, waitingOn, selectedTaskId, drag, count, collapse, rowExtras, intro, children, className = "", ...rows }: TaskGroupProps) {
  const counted = count ?? <span className="count">{tasks.length}</span>;
  const open = collapse?.open ?? true;
  return (
    <section className={`task-group ${className}`.trim()} aria-label={name} {...drag?.hook.zone(drag.zone)}>
      <Heading level={2}>
        {collapse ? (
          <button type="button" className="group-toggle" aria-expanded={open} onClick={collapse.onToggle}>
            {name}
          </button>
        ) : (
          <span>{name}</span>
        )}
        {counted}
      </Heading>
      {open && (
        <>
          {intro}
          {tasks.map((task) => (
            <TaskCard key={task.id} layout="row" task={task} waiting={waitingOn(task)} selected={task.id === selectedTaskId} drag={drag?.hook.item(task.id, drag.zone)} {...rows} {...rowExtras?.(task)} />
          ))}
          {children}
        </>
      )}
    </section>
  );
}

interface TaskListProps extends TaskRowsProps {
  /** Open tasks, already narrowed and sorted. */
  tasks: Task[];
  grouping: TaskGrouping | "epic";
  /** For Group by Epic: the Project's open epics, in the team's order. */
  epics?: Pick<Epic, "id" | "name">[];
  /** Said when there's nothing to list; by default, nothing's open. */
  emptyText?: string;
  /** Given, rows drag to a new place within their box, and this saves it. */
  onReorder?: (taskId: string, target: DropTarget) => void;
}

/** Open tasks in their groups, each a box with its count (ARCHITECTURE.md, To-Dos view switcher). What was done lately shows under them. */
export function TaskList({ tasks, grouping, epics = [], emptyText = "Nothing open. Add a task above.", onReorder, ...rows }: TaskListProps) {
  const desks = useDeskNames();
  const groups = grouping === "epic" ? groupByEpic(tasks, epics) : groupTasks(tasks, grouping, rows.directory, desks);
  // A row moves within its own box: dropping it in another project's wouldn't move it there.
  const drag = useDragReorder({ type: TASK_ID_DRAG_TYPE, sameZoneOnly: true, disabled: !onReorder, onDrop: (taskId, target) => onReorder?.(taskId, target) });
  const waitingOn = waitingLookup(tasks);
  if (groups.length === 0) return <p className="empty">{emptyText}</p>;

  return (
    <div className="task-list">
      {groups.map((group) => (
        <TaskGroup key={group.key} name={group.name} tasks={group.tasks} waitingOn={waitingOn} drag={onReorder && { hook: drag, zone: group.key }} {...rows} />
      ))}
      <p className="hint">
        Priority runs P1 (most important) to P10, inside each Priority Ladder level.
        {onReorder && " Drag a row to put it in your own order; only you see it."}
      </p>
    </div>
  );
}

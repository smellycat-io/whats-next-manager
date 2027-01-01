import type { Task } from "life-dashboard-shared-types";
import { type DropTarget, groupTasks, type TaskDirectory, type TaskGrouping, type Waiting, waitingLookup } from "life-dashboard-task-rules";
import { useDeskNames } from "life-dashboard-app-hooks";
import { useDragReorder } from "../layout/useDragReorder";
import { TASK_ID_DRAG_TYPE, TaskCard } from "./TaskCard";
import { Heading } from "../layout/Heading";

interface TaskRowsProps {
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
}

/** One List box: its name and count, then its tasks as rows. */
export function TaskGroup({ name, tasks, waitingOn, selectedTaskId, drag, ...rows }: TaskGroupProps) {
  return (
    <section className="task-group" aria-label={name} {...drag?.hook.zone(drag.zone)}>
      <Heading level={2}>
        {name} <span className="count">{tasks.length}</span>
      </Heading>
      {tasks.map((task) => (
        <TaskCard key={task.id} layout="row" task={task} waiting={waitingOn(task)} selected={task.id === selectedTaskId} drag={drag?.hook.item(task.id, drag.zone)} {...rows} />
      ))}
    </section>
  );
}

interface TaskListProps extends TaskRowsProps {
  /** Open tasks, already narrowed and sorted. */
  tasks: Task[];
  grouping: TaskGrouping;
  /** Said when there's nothing to list; by default, nothing's open. */
  emptyText?: string;
  /** Given, rows drag to a new place within their box, and this saves it. */
  onReorder?: (taskId: string, target: DropTarget) => void;
}

/** Open tasks in their groups, each a box with its count (ARCHITECTURE.md, To-Dos view switcher). Done tasks show in Kanban and Done today. */
export function TaskList({ tasks, grouping, emptyText = "Nothing open. Add a task above.", onReorder, ...rows }: TaskListProps) {
  const groups = groupTasks(tasks, grouping, rows.directory, useDeskNames());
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
        Priority runs P1 (most important) to P10, inside each Priority Ladder level. Done tasks are hidden here and shown in Kanban.
        {onReorder && " Drag a row to put it in your own order; only you see it."}
      </p>
    </div>
  );
}

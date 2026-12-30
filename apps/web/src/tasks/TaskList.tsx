import type { Task } from "life-dashboard-shared-types";
import { groupTasks, type TaskDirectory, type TaskGrouping, type Waiting, waitingLookup } from "life-dashboard-task-rules";
import { TaskCard } from "./TaskCard";
import { Heading } from "../layout/Heading";
import { useDeskNames } from "../desks/useDesksOf";

interface TaskRowsProps {
  directory: TaskDirectory;
  today: string;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onComplete: (taskId: string) => void;
  onPriority: (taskId: string, importance: number | null) => void;
}

interface TaskGroupProps extends TaskRowsProps {
  name: string;
  tasks: Task[];
  waitingOn: (task: Task) => Waiting;
}

/** One List box: its name and count, then its tasks as rows. */
export function TaskGroup({ name, tasks, waitingOn, selectedTaskId, ...rows }: TaskGroupProps) {
  return (
    <section className="task-group" aria-label={name}>
      <Heading level={2}>
        {name} <span className="count">{tasks.length}</span>
      </Heading>
      {tasks.map((task) => (
        <TaskCard key={task.id} layout="row" task={task} waiting={waitingOn(task)} selected={task.id === selectedTaskId} {...rows} />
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
}

/** Open tasks in their groups, each a box with its count (ARCHITECTURE.md, To-Dos view switcher). Done tasks show in Kanban. */
export function TaskList({ tasks, grouping, emptyText = "Nothing open. Add a task above.", ...rows }: TaskListProps) {
  const groups = groupTasks(tasks, grouping, rows.directory, useDeskNames());
  const waitingOn = waitingLookup(tasks);
  if (groups.length === 0) return <p className="empty">{emptyText}</p>;

  return (
    <div className="task-list">
      {groups.map((group) => (
        <TaskGroup key={group.key} name={group.name} tasks={group.tasks} waitingOn={waitingOn} {...rows} />
      ))}
      <p className="hint">Priority runs P1 (most important) to P10, inside each Priority Ladder level. Done tasks are hidden here and shown in Kanban.</p>
    </div>
  );
}

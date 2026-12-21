import type { Task } from "life-dashboard-shared-types";
import { groupTasks, type TaskDirectory, type TaskGrouping, waitingLookup } from "life-dashboard-task-rules";
import { TaskCard } from "./TaskCard";
import { Heading } from "../layout/Heading";
import { useDeskNames } from "../desks/useDesksOf";

interface TaskListProps {
  /** Open tasks, already narrowed and sorted. */
  tasks: Task[];
  grouping: TaskGrouping;
  directory: TaskDirectory;
  today: string;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onComplete: (taskId: string) => void;
  onPriority: (taskId: string, importance: number | null) => void;
  /** Said when there's nothing to list; by default, nothing's open. */
  emptyText?: string;
}

/** Open tasks in their groups, each a box with its count (ARCHITECTURE.md, To-Dos view switcher). Done tasks show in Kanban. */
export function TaskList({ tasks, grouping, directory, today, selectedTaskId, onSelect, onComplete, onPriority, emptyText = "Nothing open. Add a task above." }: TaskListProps) {
  const groups = groupTasks(tasks, grouping, directory, useDeskNames());
  const waitingOn = waitingLookup(tasks);
  if (groups.length === 0) return <p className="empty">{emptyText}</p>;

  return (
    <div className="task-list">
      {groups.map((group) => (
        <section key={group.key} className="task-group" aria-label={group.name}>
          <Heading level={2}>
            {group.name} <span className="count">{group.tasks.length}</span>
          </Heading>
          {group.tasks.map((task) => (
            <TaskCard
              key={task.id}
              layout="row"
              task={task}
              directory={directory}
              today={today}
              waiting={waitingOn(task)}
              selected={task.id === selectedTaskId}
              onSelect={onSelect}
              onComplete={onComplete}
              onPriority={onPriority}
            />
          ))}
        </section>
      ))}
      <p className="hint">Priority runs P1 (most important) to P10, inside each Priority Ladder level. Done tasks are hidden here and shown in Kanban.</p>
    </div>
  );
}

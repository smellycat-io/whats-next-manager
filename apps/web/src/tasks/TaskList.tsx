import type { Task } from "life-dashboard-shared-types";
import { waitingLookup } from "./availability";
import type { TaskDirectory } from "./directory";
import { groupByProject } from "./ordering";
import { TaskCard } from "./TaskCard";

interface TaskListProps {
  tasks: Task[];
  directory: TaskDirectory;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
}

/** Open tasks grouped by project, in Priority Ladder order. */
export function TaskList({ tasks, directory, selectedTaskId, onSelect }: TaskListProps) {
  const groups = groupByProject(
    tasks.filter((task) => !task.completed),
    directory,
  );
  const waitingOn = waitingLookup(tasks);
  if (groups.length === 0) return <p className="empty">Nothing open. Add a task above.</p>;

  return (
    <div className="task-list">
      {groups.map((group) => (
        <section key={group.name} className="task-group">
          <h2>{group.name}</h2>
          {group.tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              directory={directory}
              waiting={waitingOn(task)}
              selected={task.id === selectedTaskId} onSelect={onSelect}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

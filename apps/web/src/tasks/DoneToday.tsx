import type { Task } from "life-dashboard-shared-types";
import { doneToday, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { TaskGroup } from "./TaskList";

interface DoneTodayProps {
  /** The page's tasks; only those finished today show. */
  tasks: Task[];
  directory: TaskDirectory;
  today: string;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onPriority: (taskId: string, importance: number | null) => void;
}

/** The Done today view (ARCHITECTURE.md, Done and Undo): what was finished today, most recent first, each opening its task. */
export function DoneToday({ tasks, ...rows }: DoneTodayProps) {
  const done = doneToday(tasks);
  if (done.length === 0) return <p className="empty">Nothing marked done yet today.</p>;
  return (
    <div className="task-list">
      <TaskGroup name="Done today" tasks={done} waitingOn={waitingLookup(tasks)} {...rows} />
    </div>
  );
}

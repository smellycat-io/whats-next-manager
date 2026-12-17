import type { Task } from "life-dashboard-shared-types";
import { type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { TaskCard } from "./TaskCard";

interface YourWorkspaceTasksProps {
  workspaceId: string;
  /** Every task the user can see; this picks theirs in the Workspace's Projects. */
  tasks: Task[];
  directory: TaskDirectory;
  currentUserId: string | null;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onComplete: (taskId: string) => void;
}

/** Soonest deadline first, then the in-project priority (P1 first). */
function byUrgency(a: Task, b: Task): number {
  if (a.deadline !== b.deadline) return !a.deadline ? 1 : !b.deadline ? -1 : a.deadline.localeCompare(b.deadline);
  return (a.importance ?? 99) - (b.importance ?? 99);
}

/** A Workspace page's top: the open tasks assigned to the user across all its Projects. */
export function YourWorkspaceTasks({ workspaceId, tasks, directory, currentUserId, selectedTaskId, onSelect, onComplete }: YourWorkspaceTasksProps) {
  const yours = tasks
    .filter((task) => !task.completed && task.assignedToUserId === currentUserId && directory.sharedProjectOf(task)?.workspaceId === workspaceId)
    .sort(byUrgency);
  const waitingOn = waitingLookup(tasks);

  return (
    <section className="your-tasks task-list" aria-label="Your tasks">
      <h2>Your tasks</h2>
      {yours.length === 0 ? (
        <p className="empty">Nothing assigned to you here.</p>
      ) : (
        yours.map((task) => (
          <TaskCard key={task.id} task={task} directory={directory} waiting={waitingOn(task)} selected={task.id === selectedTaskId} onSelect={onSelect} onComplete={onComplete} />
        ))
      )}
    </section>
  );
}

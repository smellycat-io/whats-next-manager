import type { Task } from "life-dashboard-shared-types";

/** The Next card on a dashboard's task list (BUDGETS.md): the task's name, a detail line, and Open task. */
export function NextCard({ task, detail, onOpenTask }: { task: Task; detail: string; onOpenTask: (taskId: string) => void }) {
  return (
    <div className="next-card">
      <div className="next-card-text">
        <span className="next-label">Next</span>
        <strong>{task.name}</strong>
        <span className="next-detail">{detail}</span>
      </div>
      <button type="button" className="next-action" onClick={() => onOpenTask(task.id)}>
        Open task
      </button>
    </div>
  );
}

interface DashTaskRowProps {
  task: Task;
  detail: string;
  overdue: boolean;
  onOpenTask: (taskId: string) => void;
  /** Left out for someone who can't edit the task. */
  onComplete?: (taskId: string) => void;
}

/** One task on a dashboard list: mark it done, or open it. */
export function DashTaskRow({ task, detail, overdue, onOpenTask, onComplete }: DashTaskRowProps) {
  return (
    <li>
      {onComplete && <button type="button" className="mark-done" aria-label={`Mark "${task.name}" done`} onClick={() => onComplete(task.id)} />}
      <button type="button" className="dash-row-main" onClick={() => onOpenTask(task.id)}>
        <span>{task.name}</span>
        <span className={`dash-row-detail${overdue ? " overdue" : ""}`}>{detail}</span>
      </button>
    </li>
  );
}

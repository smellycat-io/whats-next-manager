import type { ReactNode } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { Task } from "life-dashboard-shared-types";
import { dueLabel, localToday } from "life-dashboard-task-rules";
import { BudgetSection } from "./BudgetSection";

interface DashboardPageProps {
  /** Where its budget is; Home has none of its own. */
  budgetSpace?: DriveSpace;
  /** The tasks this space shows. */
  tasks: Task[];
  canEdit: boolean;
  onOpenTask: (taskId: string) => void;
  /** What only this kind of space has, like a Workspace's Projects. */
  children?: ReactNode;
}

const UPCOMING = 5;

/**
 * A space's dashboard (BUDGETS.md), or Home's (HOME.md): where its tasks
 * stand, what's due next, and its budget, added up from everything under it.
 */
export function DashboardPage({ budgetSpace, tasks, canEdit, onOpenTask, children }: DashboardPageProps) {
  const today = localToday();
  const open = tasks.filter((task) => !task.completed);
  const labelled = open.filter((task) => task.deadline).map((task) => ({ task, due: dueLabel(task.deadline as string, today) }));
  const overdue = labelled.filter(({ due }) => due.urgency === "overdue").length;
  const upcoming = labelled.sort((a, b) => (a.task.deadline as string).localeCompare(b.task.deadline as string)).slice(0, UPCOMING);

  return (
    <div className="dashboard">
      <section className="dashboard-tasks" aria-label="Tasks">
        <dl className="dashboard-stats">
          <div>
            <dt>Open</dt>
            <dd>{open.length}</dd>
          </div>
          <div className={overdue > 0 ? "overdue" : undefined}>
            <dt>Overdue</dt>
            <dd>{overdue}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>{tasks.length - open.length}</dd>
          </div>
        </dl>
        {upcoming.length > 0 && (
          <>
            <h3>Due next</h3>
            <ul className="dashboard-due">
              {upcoming.map(({ task, due }) => (
                <li key={task.id}>
                  <button type="button" className="link-button" onClick={() => onOpenTask(task.id)}>
                    {task.name}
                  </button>
                  <span className={`badge due ${due.urgency}`}>{due.label}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {children}
      {budgetSpace && <BudgetSection space={budgetSpace} canEdit={canEdit} onOpenTask={onOpenTask} />}
    </div>
  );
}

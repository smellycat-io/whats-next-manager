import type { ReactNode } from "react";
import { type PlanningWeek, type Sprint, rangeLabel, weekdayDate } from "life-dashboard-task-rules";
import { SprintGoalLine } from "./SprintGoalLine";
import { SprintInfo } from "./SprintInfo";

interface SprintHeaderProps {
  sprint: Sprint;
  /** The planning week today is in, when the sprint shown is the one coming after it. */
  planning: PlanningWeek | null;
  /** The Workspace's own goal, saved before goals moved to each Project: shown, not changed. */
  goal: string | null;
  /** More under it, such as each Project's goal and the dashboard's task count. */
  children?: ReactNode;
}

/** One sprint's name, dates and goals (SPRINTS.md): the calendar's This sprint and the Workspace dashboard share it. */
export function SprintHeader({ sprint, planning, goal, children }: SprintHeaderProps) {
  return (
    <div className="sprint-header">
      <p className="sprint-kicker">
        {sprint.quarter.label} · Sprint {sprint.number} <SprintInfo sprint={sprint} />
      </p>
      <p className="sprint-dates">{rangeLabel(sprint.start, sprint.end)}</p>
      {planning && (
        <p className="hint">
          Planning week, {rangeLabel(planning.start, planning.end)}. This sprint starts {weekdayDate(sprint.start)}.
        </p>
      )}
      {goal && <SprintGoalLine goal={goal} />}
      {children}
    </div>
  );
}

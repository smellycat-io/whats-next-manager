import type { ReactNode } from "react";
import { type PlanningWeek, type Sprint, rangeLabel, weekdayDate } from "life-dashboard-task-rules";
import { SprintGoalLine } from "./SprintGoalLine";

interface SprintHeaderProps {
  sprint: Sprint;
  /** The planning week today is in, when the sprint shown is the one coming after it. */
  planning: PlanningWeek | null;
  goal: string | null;
  /** Given (Owners and Managers), the goal can be set here. */
  onSaveGoal?: (goal: string) => Promise<boolean>;
  /** More under it, such as the dashboard's task count and link. */
  children?: ReactNode;
}

/** One sprint's name, dates and goal (SPRINTS.md): the calendar's This sprint and the Workspace dashboard share it. */
export function SprintHeader({ sprint, planning, goal, onSaveGoal, children }: SprintHeaderProps) {
  return (
    <div className="sprint-header">
      <p className="sprint-kicker">
        {sprint.quarter.label} · Sprint {sprint.number}
      </p>
      <p className="sprint-dates">{rangeLabel(sprint.start, sprint.end)}</p>
      {planning && (
        <p className="hint">
          Planning week, {rangeLabel(planning.start, planning.end)}. This sprint starts {weekdayDate(sprint.start)}.
        </p>
      )}
      <SprintGoalLine goal={goal} onSave={onSaveGoal} />
      {children}
    </div>
  );
}

import type { ReactNode } from "react";
import { type SprintPeriod, rangeLabel, weekdayDate } from "life-dashboard-task-rules";
import { SprintGoalLine } from "./SprintGoalLine";

interface SprintRowProps {
  period: SprintPeriod;
  /** The Workspace's own goal for the sprint, saved before goals moved to each Project; a planning week has none. */
  goal: string | null;
  /** The one today is in. */
  current: boolean;
  /** Each Project's goal for it. */
  children?: ReactNode;
}

/** One sprint, or the planning week, in a quarter's list (SPRINTS.md): its dates, planning day and goals. */
export function SprintRow({ period, goal, current, children }: SprintRowProps) {
  return (
    <li className={`sprint-row${current ? " current" : ""}`} aria-current={current ? "true" : undefined}>
      <div className="sprint-row-when">
        <span className="sprint-row-name">{period.kind === "sprint" ? `Sprint ${period.number}` : "Planning week"}</span>
        <span className="sprint-row-dates">{rangeLabel(period.start, period.end)}</span>
        {current && <span className="badge">Now</span>}
      </div>
      {period.kind === "sprint" ? (
        <div className="sprint-row-detail">
          <span className="hint">Planning day: {weekdayDate(period.start)}</span>
          {goal && <SprintGoalLine goal={goal} />}
          {children}
        </div>
      ) : (
        <div className="sprint-row-detail">
          <span className="hint">Plan the next quarter's sprints.</span>
        </div>
      )}
    </li>
  );
}

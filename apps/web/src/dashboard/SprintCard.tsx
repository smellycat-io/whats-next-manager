import { useState } from "react";
import type { Task } from "life-dashboard-shared-types";
import { dayLabel, nextTask, rangeLabel, sprintDays, sprintEndLine, sprintWeeks, type SprintList } from "life-dashboard-task-rules";
import { Switcher } from "./Switcher";
import { Heading } from "../layout/Heading";

/** Rows shown in a week before "See N more". */
const SHOWN = 5;

interface SprintCardProps {
  lists: SprintList[];
  today: string;
  /** Where a task sits, after its date: "Household", "Harbor Studio site", a program. */
  contextOf: (task: Task) => string;
  onOpenTask: (taskId: string) => void;
  onComplete: (taskId: string) => void;
}

/**
 * The two-week sprint (BUDGETS.md, Dashboards): tasks due in the next 14
 * days and overdue ones, by list, each split by week with empty weeks
 * left out. Your tasks starts with the Next card. One line ends the list.
 */
export function SprintCard({ lists, today, contextOf, onOpenTask, onComplete }: SprintCardProps) {
  const [index, setIndex] = useState(0);
  const list = lists[Math.min(index, lists.length - 1)];
  const next = list.key === "yours" ? nextTask(list.tasks, today) : undefined;
  const rest = list.tasks.filter((task) => task !== next);
  const days = sprintDays(today);
  // Empty weeks are left out; the Next card counts as its week's task. With nothing due, the top priorities stand in.
  const weeks = list.byPriority ? [{ label: "Top priorities", tasks: rest }] : sprintWeeks(rest, today).filter((week) => week.tasks.length > 0);

  return (
    <section className="dash-card sprint" aria-labelledby="sprint-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="sprint-title">Two-week sprint</Heading>
          <p className="dash-card-sub">{rangeLabel(days[0], days[days.length - 1])}</p>
        </div>
      </header>
      <Switcher label="Sprint lists" options={lists.map(({ key, label, tasks }) => ({ key, label, count: tasks.length }))} index={lists.indexOf(list)} onChange={setIndex} />
      {next && (
        <div className="next-card">
          <div className="next-card-text">
            <span className="next-label">Next</span>
            <strong>{next.name}</strong>
            <span className="next-detail">Due today · {contextOf(next)}</span>
          </div>
          <button type="button" className="next-action" onClick={() => onOpenTask(next.id)}>
            Open task
          </button>
        </div>
      )}
      {weeks.length > 0 && (
        <div className="sprint-weeks">
          {weeks.map((week) => (
            <SprintWeek key={week.label} label={week.label} tasks={week.tasks} today={today} contextOf={contextOf} onOpenTask={onOpenTask} onComplete={onComplete} />
          ))}
        </div>
      )}
      <p className="hint">{sprintEndLine(list, list.tasks.length > 0, today)}</p>
    </section>
  );
}

function SprintWeek({ label, tasks, today, contextOf, onOpenTask, onComplete }: { label: string; tasks: Task[]; today: string } & Pick<SprintCardProps, "contextOf" | "onOpenTask" | "onComplete">) {
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, SHOWN);
  return (
    <div className="sprint-week">
      <Heading level={3}>{label}</Heading>
      <ul className="dash-rows">
        {shown.map((task) => (
          <li key={task.id}>
            <button type="button" className="mark-done" aria-label={`Mark "${task.name}" done`} onClick={() => onComplete(task.id)} />
            <button type="button" className="dash-row-main" onClick={() => onOpenTask(task.id)}>
              <span>{task.name}</span>
              <span className={`dash-row-detail${task.deadline !== null && task.deadline.slice(0, 10) < today ? " overdue" : ""}`}>
                {task.deadline !== null ? dayLabel(task.deadline, today) : "No date"} · {contextOf(task)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {tasks.length > SHOWN && (
        <button type="button" className="link-button" onClick={() => setAll((open) => !open)}>
          {all ? "See fewer" : `See ${tasks.length - SHOWN} more`}
        </button>
      )}
    </div>
  );
}

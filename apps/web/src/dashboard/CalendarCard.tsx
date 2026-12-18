import { useState } from "react";
import type { Task } from "life-dashboard-shared-types";
import { dayLabel, sprintDays, weekdayOf } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";

interface CalendarCardProps {
  /** Open tasks in the dashboard's scope. */
  tasks: Task[];
  today: string;
  onOpenTask: (taskId: string) => void;
}

/**
 * The sprint's 14 days (BUDGETS.md, Dashboards): a ring for a day with
 * tasks due, and a dot for one with events. Google Calendar isn't
 * connected yet, so no day has events: a Connect slot keeps their place.
 */
export function CalendarCard({ tasks, today, onOpenTask }: CalendarCardProps) {
  const [chosen, setChosen] = useState(today);
  const dueOn = (date: string) => tasks.filter((task) => !task.completed && task.deadline?.slice(0, 10) === date);
  const due = dueOn(chosen);

  return (
    <section className="dash-card calendar-card" aria-labelledby="calendar-title">
      <header className="dash-card-header">
        <Heading level={2} id="calendar-title">Calendar</Heading>
      </header>
      <div className="calendar-days" role="group" aria-label="Pick a day">
        {sprintDays(today).map((date) => {
          const { weekday, day } = weekdayOf(date);
          const hasDue = dueOn(date).length > 0;
          return (
            <button key={date} type="button" className={`calendar-day${date === today ? " today" : ""}`} aria-pressed={date === chosen} onClick={() => setChosen(date)}>
              <span className="calendar-weekday">{weekday}</span>
              <span className="calendar-date">{day}</span>
              <span className="calendar-marks" aria-label={hasDue ? "Tasks due" : undefined}>
                {hasDue && <span className="mark-due" />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="calendar-key hint">
        <span className="mark-event" /> Event <span className="mark-due" /> Task due
      </p>
      <Heading level={3}>{dayLabel(chosen, today)}</Heading>
      <ul className="calendar-list">
        {due.map((task) => (
          <li key={task.id}>
            <span className="calendar-when">Due</span>
            <button type="button" className="calendar-item" onClick={() => onOpenTask(task.id)}>
              {task.name}
            </button>
          </li>
        ))}
      </ul>
      {due.length === 0 && <p className="hint">Nothing due.</p>}
      <div className="connect-slot">
        <div className="unplaced-text">
          <strong>Connect Google Calendar</strong>
          <span className="hint">Your events will show beside what's due.</span>
        </div>
        <span className="coming-soon-badge">Coming soon</span>
      </div>
    </section>
  );
}

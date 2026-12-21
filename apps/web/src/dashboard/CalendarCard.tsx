import { useState } from "react";
import type { CalendarDeadline, Task } from "life-dashboard-shared-types";
import { calendarLabel, dayLabel, deadlinesOn, sprintDays, weekdayOf } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";

interface CalendarCardProps {
  /** Open tasks in the dashboard's scope. */
  tasks: Task[];
  /** Home's every deadline, or the space's own (DEADLINES.md). */
  deadlines: CalendarDeadline[];
  today: string;
  onOpenTask: (taskId: string) => void;
}

/**
 * The sprint's 14 days (BUDGETS.md, Dashboards): a ring for a day with
 * tasks due, a dot for one with events, and a red outline, date and bar
 * for a deadline, listed first (DEADLINES.md). Google Calendar isn't
 * connected yet, so no day has events: a Connect slot keeps their place.
 */
export function CalendarCard({ tasks, deadlines, today, onOpenTask }: CalendarCardProps) {
  const [chosen, setChosen] = useState(today);
  const dueOn = (date: string) => tasks.filter((task) => !task.completed && task.deadline?.slice(0, 10) === date);
  const due = dueOn(chosen);
  const chosenDeadlines = deadlinesOn(deadlines, chosen);

  return (
    <section className="dash-card calendar-card" aria-labelledby="calendar-title">
      <header className="dash-card-header">
        <Heading level={2} id="calendar-title">Calendar</Heading>
      </header>
      <div className="calendar-days" role="group" aria-label="Pick a day">
        {sprintDays(today).map((date) => {
          const { weekday, day } = weekdayOf(date);
          const hasDue = dueOn(date).length > 0;
          const hasDeadline = deadlinesOn(deadlines, date).length > 0;
          const marks = [hasDeadline && "Deadline", hasDue && "Tasks due"].filter(Boolean).join(", ");
          return (
            <button
              key={date}
              type="button"
              className={`calendar-day${date === today ? " today" : ""}${hasDeadline ? " deadline" : ""}`}
              aria-pressed={date === chosen}
              onClick={() => setChosen(date)}
            >
              <span className="calendar-weekday">{weekday}</span>
              <span className="calendar-date">{day}</span>
              <span className="calendar-marks" aria-label={marks || undefined}>
                {hasDeadline && <span className="mark-deadline" />}
                {hasDue && <span className="mark-due" />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="calendar-key hint">
        <span className="mark-event" /> Event <span className="mark-due" /> Task due <span className="mark-deadline" /> <strong className="deadline-key">Deadline</strong>
      </p>
      <Heading level={3}>{dayLabel(chosen, today)}</Heading>
      <ul className="calendar-list">
        {chosenDeadlines.map((deadline) => (
          <li key={deadline.id} className="calendar-deadline">
            <span className="calendar-when">Deadline</span>
            <span className="calendar-item">{calendarLabel(deadline)}</span>
          </li>
        ))}
        {due.map((task) => (
          <li key={task.id}>
            <span className="calendar-when">Due</span>
            <button type="button" className="calendar-item" onClick={() => onOpenTask(task.id)}>
              {task.name}
            </button>
          </li>
        ))}
      </ul>
      {due.length === 0 && chosenDeadlines.length === 0 && <p className="hint">Nothing due.</p>}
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

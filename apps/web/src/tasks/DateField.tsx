import { useEffect, useRef, useState } from "react";
import { dayMarks, localToday, monthTitle, monthWeeks, shiftMonth, weekdayDate } from "life-dashboard-task-rules";

interface DateFieldProps {
  /** Its name, for screen readers: "Start date", "Deadline". */
  label: string;
  /** YYYY-MM-DD, or null for none. */
  value: string | null;
  onChange: (date: string | null) => void;
  disabled?: boolean;
}

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * A date, picked from the app's own calendar (ARCHITECTURE.md, Dates)
 * rather than the browser's, so today (ringed) never looks like the date
 * that's set (filled).
 */
export function DateField({ label, value, onChange, disabled }: DateFieldProps) {
  const today = localToday();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState((value ?? today).slice(0, 7));
  const box = useRef<HTMLDivElement>(null);

  // Opening shows the set date's month; a click outside or Escape closes it.
  useEffect(() => {
    if (!open) return;
    setMonth((value ?? today).slice(0, 7));
    const outside = (event: MouseEvent) => box.current && !box.current.contains(event.target as Node) && setOpen(false);
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
    // Only on opening: moving between months mustn't snap back.
  }, [open]);

  function pick(date: string | null) {
    onChange(date);
    setOpen(false);
  }

  return (
    <div className="date-field" ref={box}>
      <button type="button" className="date-field-button" aria-label={label} aria-expanded={open} disabled={disabled} onClick={() => setOpen((was) => !was)}>
        {value ? `${weekdayDate(value)}, ${value.slice(0, 4)}` : "No date"}
      </button>
      {open && (
        <div className="date-picker" role="dialog" aria-label={label}>
          <div className="date-picker-month">
            <button type="button" className="quiet" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
              ‹
            </button>
            <strong>{monthTitle(month)}</strong>
            <button type="button" className="quiet" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
              ›
            </button>
          </div>
          <div className="date-picker-grid" role="grid">
            {WEEKDAYS.map((weekday, index) => (
              <span key={index} className="date-picker-weekday" aria-hidden="true">
                {weekday}
              </span>
            ))}
            {monthWeeks(month)
              .flat()
              .map((day, index) => {
                if (!day) return <span key={`gap-${index}`} />;
                const marks = dayMarks(day, today, value);
                return (
                  <button
                    key={day}
                    type="button"
                    className={`date-picker-day${marks.today ? " today" : ""}${marks.set ? " set" : ""}`}
                    aria-label={`${weekdayDate(day)}${marks.today ? ", today" : ""}`}
                    aria-pressed={marks.set}
                    onClick={() => pick(day)}
                  >
                    {Number(day.slice(8))}
                  </button>
                );
              })}
          </div>
          <div className="date-picker-foot">
            <span className="hint">
              <span className="date-picker-key today" /> Today <span className="date-picker-key set" /> Set
            </span>
            <button type="button" className="quiet" onClick={() => pick(today)}>
              Today
            </button>
            {value && (
              <button type="button" className="quiet" onClick={() => pick(null)}>
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** How soon a task is due: past, within the next three days, or later. */
export type DueUrgency = "overdue" | "soon" | "later";

export interface DueLabel {
  label: string;
  urgency: DueUrgency;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SOON_DAYS = 3;

/** Whole days from `today` to `date`, both YYYY-MM-DD. */
function daysBetween(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** "Dec 18", with the year only when it isn't this one. Written out: Hermes lacks full Intl. */
function shortDate(date: string, today: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}${date.slice(0, 4) === today.slice(0, 4) ? "" : `, ${year}`}`;
}

/**
 * A card's deadline badge: "Overdue · Dec 18", "Due today", "Due tomorrow"
 * or "Due Dec 18", and how urgent it is, for its color. A done task's
 * deadline is never urgent.
 */
export function dueLabel(deadline: string, today: string, completed = false): DueLabel {
  const date = deadline.slice(0, 10);
  const days = daysBetween(today, date);
  if (completed) return { label: `Due ${shortDate(date, today)}`, urgency: "later" };
  if (days < 0) return { label: `Overdue · ${shortDate(date, today)}`, urgency: "overdue" };
  if (days === 0) return { label: "Due today", urgency: "soon" };
  if (days === 1) return { label: "Due tomorrow", urgency: "soon" };
  return { label: `Due ${shortDate(date, today)}`, urgency: days <= SOON_DAYS ? "soon" : "later" };
}


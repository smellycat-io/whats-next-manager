import { addDays } from "./dashboard";

/*
 * The apps' own date picker (ARCHITECTURE.md, Dates): a month at a time,
 * weeks from Sunday, with today and the date that's set marked apart.
 */

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "March 29", for a date in a sentence. */
export function monthDay(date: string): string {
  const [, month, day] = date.slice(0, 10).split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${day}`;
}

/** "December 2026" for a month ("2026-12") or any date in it. */
export function monthTitle(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return `${MONTH_NAMES[number - 1]} ${year}`;
}

/** The month a step away: -1 the one before, 1 the one after. */
export function shiftMonth(month: string, step: number): string {
  const [year, number] = month.split("-").map(Number);
  const index = year * 12 + number - 1 + step;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** A month's days as weeks from Sunday, YYYY-MM-DD, with null before the 1st and after the last. */
export function monthWeeks(month: string): (string | null)[][] {
  const first = `${month.slice(0, 7)}-01`;
  const [year, number] = first.split("-").map(Number);
  const lead = new Date(year, number - 1, 1).getDay();
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = first; day.startsWith(month.slice(0, 7)); day = addDays(day, 1)) days.push(day);
  while (days.length % 7) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

/** How a day shows: today ringed, the set date filled, both when they're the same day. */
export function dayMarks(day: string, today: string, set: string | null): { today: boolean; set: boolean } {
  return { today: day === today, set: day === set };
}

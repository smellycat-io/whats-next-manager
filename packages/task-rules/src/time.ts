const UNITS = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
] as const;

type Unit = (typeof UNITS)[number][0];

/**
 * "5 minutes ago", "yesterday", "in 3 hours"; "just now" under a minute.
 * Written out rather than with Intl.RelativeTimeFormat, which Hermes
 * (React Native's JavaScript engine) doesn't have on Android.
 */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative(Math.trunc(seconds / size), unit);
  }
  return "just now";
}

/** A whole number of units from now: negative is past, positive is future. */
function relative(amount: number, unit: Unit): string {
  if (unit === "day" && amount === -1) return "yesterday";
  if (unit === "day" && amount === 1) return "tomorrow";
  const count = Math.abs(amount);
  const label = `${count} ${unit}${count === 1 ? "" : "s"}`;
  return amount < 0 ? `${label} ago` : `in ${label}`;
}

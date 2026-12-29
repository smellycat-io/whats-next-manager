import { can, type CalendarDeadline, type Deadline, type Task, type TrackerRow } from "life-dashboard-shared-types";
import { shortDate } from "./dashboard";
import type { TaskDirectory } from "./directory";
import { matchesFilter } from "./filters";

/** A space whose deadlines a page shows, with the name its cards give it. */
export interface DeadlineSpace {
  kind: Deadline["space"]["kind"];
  id: string;
  name: string;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * The spaces whose deadlines a page's Deadlines tab shows (DEADLINES.md):
 * its own; a Workspace's, its Projects' too; an Area's, those of the
 * spaces filed under it, a filed Workspace's Projects included. The
 * directory lists only spaces the person can see.
 */
export function deadlineSpaces(page: { kind: DeadlineSpace["kind"]; id: string }, directory: TaskDirectory): DeadlineSpace[] {
  const own = page.kind === "area" ? directory.area(page.id) : page.kind === "project" ? directory.project(page.id) : directory.workspace(page.id);
  if (!own) return [];
  const projectsOf = (workspaceId: string) => directory.projectsInWorkspace(workspaceId).map(({ id, name }) => ({ kind: "project" as const, id, name }));
  const spaces: DeadlineSpace[] = [{ kind: page.kind, id: page.id, name: own.name }];
  if (page.kind === "workspace") spaces.push(...projectsOf(page.id));
  if (page.kind === "area") {
    const { workspaces, projects } = directory.filedInArea(page.id);
    for (const workspace of workspaces) spaces.push({ kind: "workspace", id: workspace.id, name: workspace.name }, ...projectsOf(workspace.id));
    spaces.push(...projects.map(({ id, name }) => ({ kind: "project" as const, id, name })));
  }
  return spaces.filter((space, index) => spaces.findIndex((other) => other.kind === space.kind && other.id === space.id) === index);
}

/** Deadlines to come, soonest first, then those past, most recent first. */
export function byDate<D extends Deadline>(deadlines: D[], today: string): { upcoming: D[]; past: D[] } {
  const sorted = [...deadlines].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  return { upcoming: sorted.filter((deadline) => deadline.date >= today), past: sorted.filter((deadline) => deadline.date < today).reverse() };
}

/** A calendar day's deadlines, listed above its tasks due. */
export function deadlinesOn<D extends CalendarDeadline>(deadlines: D[], date: string): D[] {
  return deadlines.filter((deadline) => deadline.date === date);
}

/** What a calendar lists for a deadline: its name, and on Home its space's. */
export function calendarLabel({ name, spaceName }: CalendarDeadline): string {
  return spaceName ? `${name} · ${spaceName}` : name;
}

/** The date block on a deadline's card: "DEC" over "22". */
export function dateBlock(date: string): { month: string; day: number } {
  const [, month, day] = date.split("-").map(Number);
  return { month: MONTHS[month - 1], day };
}

/** How far off it is: "Today", "Tomorrow", "In 5 days", "Yesterday" or "3 days ago". */
export function countdown(date: string, today: string): string {
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/** The deadline's linked tasks that the person sees, in the order they were linked. */
export function linkedTasks(deadline: Deadline, tasks: Task[]): Task[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return deadline.links.flatMap((link) => byId.get(link.taskId) ?? []);
}

/** "1 of 3 done". */
export function doneCount(linked: Task[]): string {
  return `${linked.filter((task) => task.completed).length} of ${linked.length} done`;
}

/**
 * What's wrong with a linked open task's date (DEADLINES.md: linking never
 * changes it): due after the deadline, or no date at all.
 */
export function linkWarning(task: Task, deadline: Deadline): { tone: "late" | "undated"; label: string } | null {
  if (task.completed) return null;
  if (!task.deadline) return { tone: "undated", label: `Give it a date before ${shortDate(deadline.date)}` };
  if (task.deadline.slice(0, 10) > deadline.date) return { tone: "late", label: "Due after this deadline" };
  return null;
}

/** Tasks that could be linked by hand: the deadline's space's, not linked yet, open ones first, by name. */
export function linkableTasks(deadline: Deadline, tasks: Task[], directory: TaskDirectory): Task[] {
  const linked = new Set(deadline.links.map((link) => link.taskId));
  return tasks
    .filter((task) => !linked.has(task.id) && matchesFilter(task, deadline.space, directory))
    .sort((a, b) => Number(a.completed) - Number(b.completed) || a.name.localeCompare(b.name));
}

/** Whether the person may add, change and link deadlines in the space: an Area or own project always, a shared one by their role (PERMISSIONS.md). */
export function mayEditDeadlines(space: { kind: DeadlineSpace["kind"]; id: string }, directory: TaskDirectory): boolean {
  if (space.kind === "area") return directory.area(space.id) !== undefined;
  const shared = space.kind === "workspace" ? directory.workspace(space.id) : directory.project(space.id);
  if (!shared) return false;
  return can("shared" in shared && !shared.shared ? "owner" : shared.role, "tasks", "edit");
}

/** The tasks under "Might also fit": the manager's close matches the person sees, not linked yet. */
export function suggestedTasks(deadline: Deadline, tasks: Task[]): Task[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return deadline.suggestions.flatMap((taskId) => byId.get(taskId) ?? []);
}

/** What the card says about its links: "3 tasks linked from the description", or that the manager is checking. */
export function linksLine(deadline: Deadline, linked: Task[]): string {
  if (deadline.matching === "working") return "Checking for matching tasks…";
  if (deadline.matching === "queued") return "Waiting for the Mac to check for matching tasks…";
  const count = `${linked.length} task${linked.length === 1 ? "" : "s"} linked`;
  const auto = new Set(deadline.links.filter((link) => link.source === "auto").map((link) => link.taskId));
  return linked.length > 0 && linked.every((task) => auto.has(task.id)) ? `${count} from the description` : count;
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

function monthOf(word: string): number | null {
  const index = MONTH_NAMES.findIndex((name) => word.length >= 3 && name.startsWith(word.toLowerCase().replace(/\.$/, "")));
  return index === -1 ? null : index + 1;
}

// The full dates a tracker cell can hold: 2027-03-15, 3/15/2027, March 15, 2027 (or Mar 15 2027), 15 March 2027.
const DATE_PATTERNS: { pattern: RegExp; read: (match: RegExpMatchArray) => string | null }[] = [
  { pattern: /\b(\d{4})-(\d{2})-(\d{2})\b/g, read: ([, y, m, d]) => isoDate(+y, +m, +d) },
  { pattern: /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, read: ([, m, d, y]) => isoDate(+y, +m, +d) },
  { pattern: /\b([A-Za-z]{3,9}\.?) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/g, read: ([, m, d, y]) => (monthOf(m) ? isoDate(+y, monthOf(m)!, +d) : null) },
  { pattern: /\b(\d{1,2}) ([A-Za-z]{3,9}\.?),? (\d{4})\b/g, read: ([, d, m, y]) => (monthOf(m) ? isoDate(+y, monthOf(m)!, +d) : null) },
];

/**
 * The one date a tracker's Deadlines cell gives, as YYYY-MM-DD; null when
 * it isn't clear: no full date (a month without a year doesn't count), one
 * that doesn't exist, or two different dates.
 */
export function clearDate(text: string): string | null {
  const dates = new Set<string>();
  for (const { pattern, read } of DATE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const date = read(match);
      if (date) dates.add(date);
    }
  }
  return dates.size === 1 ? [...dates][0] : null;
}

/** A Programs row whose Deadlines cell has a clear date, offered as a deadline. */
export interface TrackerOffer {
  rowId: string;
  name: string;
  date: string;
  /** The cell's text, kept as what has to be true by then. */
  description: string;
}

/**
 * The tracker's Programs rows a Deadlines tab offers to add (DEADLINES.md,
 * From the tracker): those whose Deadlines cell has a clear date and that
 * aren't a deadline yet. Soonest first.
 */
export function trackerOffers(rows: TrackerRow[], deadlines: Pick<Deadline, "trackerRowId">[]): TrackerOffer[] {
  const added = new Set(deadlines.map((deadline) => deadline.trackerRowId));
  return rows
    .filter((row) => row.tab === "programs" && !added.has(row.id))
    .flatMap((row) => {
      const cell = (row.cells.deadlines ?? "").trim();
      const date = clearDate(cell);
      return date ? [{ rowId: row.id, name: row.cells.name?.trim() || "Program", date, description: cell }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

import { describe, expect, it } from "vitest";
import type { Deadline, Project, Task, TrackerRow } from "life-dashboard-shared-types";
import { weekdayDate } from "./dashboard";
import { byDate, calendarLabel, clearDate, trackerOffers, countdown, deadlinesOn, linksLine, suggestedTasks, dateBlock, deadlineSpaces, doneCount, linkableTasks, linkedTasks, linkWarning, mayEditDeadlines } from "./deadlines";
import { TaskDirectory } from "./directory";

/** Made-up sample spaces: a Harbor Workspace with Pier and Dock Projects, filed under a Work Area, and a Garden project. */
const project = (id: string, name: string, fields: Partial<Project> = {}): Project => ({
  id,
  name,
  areaIds: [],
  isWorkRole: false,
  marketRateMin: null,
  marketRateMax: null,
  shared: true,
  role: "staff",
  settings: null,
  workspaceId: "harbor",
  priorityLevelId: null,
  ...fields,
});

const directory = new TaskDirectory({
  areas: [{ id: "work", name: "Work", kind: "work", defaultPriorityLevelId: "", sharedWorkspaceId: null }],
  workspaces: [{ id: "harbor", name: "Harbor", areaIds: ["work"], role: "staff" }] as never,
  projects: [project("pier", "Pier"), project("dock", "Dock"), project("garden", "Garden", { shared: false, role: null, workspaceId: null, areaIds: ["work"] })],
  levels: [],
});

const task = (id: string, fields: Partial<Task> = {}) => ({ id, name: id, description: null, subtasks: [], projectId: null, areaIds: [], completed: false, deadline: null, ...fields }) as Task;

const deadline = (fields: Partial<Deadline> = {}): Deadline => ({
  id: "d",
  name: "Launch",
  date: "2026-12-22",
  description: null,
  space: { kind: "project", id: "pier" },
  links: [],
  suggestions: [],
  matching: null,
  matchedAt: null,
  trackerRowId: null,
  ...fields,
});

const link = (taskId: string) => ({ taskId, source: "manual" as const, linkedBy: "u", linkedAt: "2026-12-01T00:00:00Z" });

describe("which spaces a Deadlines tab shows", () => {
  it("shows a Workspace's own and its Projects'", () => {
    expect(deadlineSpaces({ kind: "workspace", id: "harbor" }, directory).map(({ kind, id }) => `${kind}:${id}`)).toEqual(["workspace:harbor", "project:dock", "project:pier"]);
  });

  it("shows an Area's own and what's filed under it", () => {
    expect(deadlineSpaces({ kind: "area", id: "work" }, directory).map(({ name }) => name)).toEqual(["Work", "Harbor", "Dock", "Pier", "Garden"]);
  });

  it("shows only a Project's own", () => {
    expect(deadlineSpaces({ kind: "project", id: "pier" }, directory)).toEqual([{ kind: "project", id: "pier", name: "Pier" }]);
  });

  it("lets members edit, viewers and strangers not", () => {
    const viewing = new TaskDirectory({ areas: [], workspaces: [{ id: "harbor", name: "Harbor", areaIds: [], role: "viewer" }] as never, projects: [project("pier", "Pier", { role: "viewer" })], levels: [] });
    expect([mayEditDeadlines({ kind: "workspace", id: "harbor" }, directory), mayEditDeadlines({ kind: "project", id: "garden" }, directory), mayEditDeadlines({ kind: "area", id: "work" }, directory)]).toEqual([true, true, true]);
    expect([mayEditDeadlines({ kind: "workspace", id: "harbor" }, viewing), mayEditDeadlines({ kind: "project", id: "pier" }, viewing), mayEditDeadlines({ kind: "area", id: "nope" }, viewing)]).toEqual([false, false, false]);
  });

  it("shows nothing for a space the person can't see", () => {
    expect(deadlineSpaces({ kind: "project", id: "hidden" }, directory)).toEqual([]);
  });
});

describe("a deadline's dates", () => {
  it("puts those to come first, soonest first, and past ones after, latest first", () => {
    const { upcoming, past } = byDate([deadline({ id: "a", date: "2027-01-15" }), deadline({ id: "b", date: "2026-12-10" }), deadline({ id: "c", date: "2026-12-20" }), deadline({ id: "d", date: "2026-12-01" })], "2026-12-20");
    expect(upcoming.map(({ id }) => id)).toEqual(["c", "a"]);
    expect(past.map(({ id }) => id)).toEqual(["b", "d"]);
  });

  it("counts the days", () => {
    expect(["2026-12-17", "2026-12-18", "2026-12-22", "2026-12-16", "2026-12-14"].map((date) => countdown(date, "2026-12-17"))).toEqual(["Today", "Tomorrow", "In 5 days", "Yesterday", "3 days ago"]);
  });

  it("finds a calendar day's deadlines and names them, with the space on Home", () => {
    const home = [deadline({ id: "a", spaceName: "Pier" } as Partial<Deadline>), deadline({ id: "b", date: "2026-12-23" })];
    expect(deadlinesOn(home, "2026-12-22").map(calendarLabel)).toEqual(["Launch · Pier"]);
    expect(deadlinesOn(home, "2026-12-23").map(calendarLabel)).toEqual(["Launch"]);
  });

  it("writes the date block and the day", () => {
    expect(dateBlock("2027-01-15")).toEqual({ month: "JAN", day: 15 });
    expect(weekdayDate("2026-12-22")).toBe("Tue, Dec 22");
  });
});

describe("a deadline's tasks", () => {
  const tasks = [task("deck", { projectId: "pier", deadline: "2026-12-18" }), task("signer", { projectId: "pier", deadline: "2026-12-28" }), task("bank", { projectId: "pier" }), task("logo", { projectId: "pier", completed: true }), task("dock-task", { projectId: "dock" })];

  it("lists the linked tasks the person sees, in link order, and counts the done ones", () => {
    const linked = linkedTasks(deadline({ links: [link("logo"), link("deck"), link("gone")] }), tasks);
    expect(linked.map(({ id }) => id)).toEqual(["logo", "deck"]);
    expect(doneCount(linked)).toBe("1 of 2 done");
  });

  it("flags a task due after the deadline, or with no date, but not a done one", () => {
    const launch = deadline();
    expect(tasks.map((each) => linkWarning(each, launch))).toEqual([null, { tone: "late", label: "Due after this deadline" }, { tone: "undated", label: "Give it a date before Dec 22" }, null, { tone: "undated", label: "Give it a date before Dec 22" }]);
  });

  it("offers the space's tasks that aren't linked yet, open ones first", () => {
    expect(linkableTasks(deadline({ links: [link("deck")] }), tasks, directory).map(({ id }) => id)).toEqual(["bank", "signer", "logo"]);
  });

  it("lists the manager's close matches the person sees", () => {
    expect(suggestedTasks(deadline({ suggestions: ["signer", "gone"] }), tasks).map(({ id }) => id)).toEqual(["signer"]);
  });

  it("says how its tasks were linked, or that the manager is checking", () => {
    const auto = { ...link("deck"), source: "auto" as const };
    expect(linksLine(deadline({ links: [auto] }), [tasks[0]])).toBe("1 task linked from the description");
    expect(linksLine(deadline({ links: [auto, link("bank")] }), [tasks[0], tasks[2]])).toBe("2 tasks linked");
    expect(linksLine(deadline(), [])).toBe("0 tasks linked");
    expect(linksLine(deadline({ matching: "working" }), [])).toBe("Checking for matching tasks…");
    expect(linksLine(deadline({ matching: "queued" }), [])).toBe("Waiting for the Mac to check for matching tasks…");
  });
});

describe("clearDate", () => {
  it.each([
    ["2027-03-15", "2027-03-15"],
    ["Grant due 3/15/2027", "2027-03-15"],
    ["Application closes March 15, 2027", "2027-03-15"],
    ["Mar. 15th 2027 (board vote)", "2027-03-15"],
    ["15 Mar 2027", "2027-03-15"],
    ["Mar 15 2027", "2027-03-15"],
    ["March 15, 2027; confirm by 2027-03-15", "2027-03-15"],
  ])("reads %s", (text, date) => expect(clearDate(text)).toBe(date));

  it.each([["March 15"], ["Spring 2027"], ["2027-02-30"], ["Mar 1, 2027 and Apr 1, 2027"], ["Maybe 15 2027"], [""]])("finds no clear date in %j", (text) =>
    expect(clearDate(text)).toBeNull(),
  );
});

describe("trackerOffers", () => {
  const row = (id: string, cells: Record<string, string>, tab: TrackerRow["tab"] = "programs"): TrackerRow =>
    ({ id, tab, ledBy: null, position: 0, cells, clientAnswer: null }) as TrackerRow;

  it("offers the Programs rows with a clear date that aren't deadlines yet, soonest first", () => {
    const rows = [
      row("gala", { name: "Spring gala", deadlines: "Venue booked by April 2, 2027" }),
      row("grant", { name: "Arts grant", deadlines: "2027-03-15" }),
      row("added", { name: "Board retreat", deadlines: "2027-01-10" }),
      row("vague", { name: "Summer camp", deadlines: "Sometime in June" }),
      row("asset", { name: "Carousel", deadlines: "2027-01-01" }, "assets"),
    ];
    expect(trackerOffers(rows, [{ trackerRowId: "added" }])).toEqual([
      { rowId: "grant", name: "Arts grant", date: "2027-03-15", description: "2027-03-15" },
      { rowId: "gala", name: "Spring gala", date: "2027-04-02", description: "Venue booked by April 2, 2027" },
    ]);
  });
});

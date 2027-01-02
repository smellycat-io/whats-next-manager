import { describe, expect, it } from "vitest";
import { type Epic, type Project, type ProjectSprint, type Task, can } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { sprintLayout } from "./sprint-list";
import { noSprintLine, sprintDatesLine, openQuestionsLabel, otherEpicsLine, plannedByLine, sprintEpicDetail, sprintEpics, sprintTally, sprintTaskList } from "./sprint-dashboard";
import { currentSprint } from "./sprints";

// PMI's calendar: sprint 1 is December 28 to January 10; Q1's planning week is March 22 to 28.
const PMI = "2026-12-28";
const SPRINT = { start: "2026-12-28", end: "2027-01-10" };
const at = (day: number, month = 0, year = 2027) => new Date(year, month, day, 12).toISOString();
const task = (id: string, fields: Partial<Task> = {}) =>
  ({
    id,
    name: id,
    projectId: "maf",
    epicId: null,
    status: "To Do",
    completed: false,
    completedAt: null,
    updatedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
    deadline: null,
    place: "sprint:2026-12-28",
    assignedToUserId: null,
    rolledOverFrom: null,
    blockedByTaskIds: [],
    startDate: null,
    subtasks: [],
    ...fields,
  }) as Task;
const ids = (list: { id: string }[]) => list.map((each) => each.id);

describe("This sprint's counts match the List", () => {
  const tasks = [
    task("a"),
    task("b"),
    task("q1", { place: "questions:2026-12-28", status: "Backlog" }),
    task("q2", { place: "questions:2026-12-28", status: "Backlog" }),
    task("sb", { place: "sprint-backlog:2026-12-28", status: "Backlog" }),
    task("next", { place: "sprint:2027-01-11" }),
    task("done", { completed: true, status: "Done", completedAt: at(4) }),
    task("old", { completed: true, status: "Done", completedAt: at(20, 11, 2026) }),
  ];

  it("counts open and done as the List's heading does, and open questions apart, not as open", () => {
    const list = sprintLayout(tasks, { anchor: PMI, today: "2027-01-05" });
    const tally = sprintTally(tasks, SPRINT);
    expect(tally).toEqual({ open: list.thisSprint.tasks.length, done: list.done.length, questions: list.thisSprint.questions.length });
    expect(tally).toEqual({ open: 2, done: 1, questions: 2 });
    expect(openQuestionsLabel(2)).toBe("2 open questions");
    expect(openQuestionsLabel(0)).toBeNull();
  });
});

describe("a sprint's planning", () => {
  const sprint = (fields: Partial<ProjectSprint>): ProjectSprint => ({ startDate: PMI, goal: null, planned: false, plannedBy: null, plannedAt: null, plannedOn: null, teamApproved: false, ...fields });
  const nameOf = (userId: string) => (userId === "dana" ? "Dana" : "Someone");

  it("says nothing for a sprint nobody has planned", () => {
    expect(plannedByLine(undefined, nameOf)).toBeNull();
    expect(plannedByLine(sprint({ goal: "Sign the trust" }), nameOf)).toBeNull();
  });

  it("names who planned it and on their day", () => {
    expect(plannedByLine(sprint({ planned: true, plannedBy: "dana", plannedOn: "2026-12-29", plannedAt: "2026-12-30T01:00:00Z", teamApproved: true }), nameOf)).toBe(
      "Planned by Dana on December 29. The team approved it.",
    );
  });

  it("says which day of the Workspace's sprint it is", () => {
    expect(sprintDatesLine(SPRINT, "2026-12-31")).toBe("December 28 to January 10 · day 4 of 14 · the Workspace's sprint");
  });

  it("in a planning week, says there's no sprint and when the next one starts", () => {
    const { sprint: next, planning } = currentSprint(PMI, "2027-03-24");
    expect(planning).not.toBeNull();
    expect(sprintDatesLine(next, "2027-03-24")).toBe("March 29 to April 11 · the Workspace's sprint");
    expect(noSprintLine(next)).toBe("No sprint this week. The next sprint starts March 29.");
  });
});

describe("Tasks this sprint", () => {
  const blocker = task("blocker", { place: "backlog" });
  const held = task("held", { blockedByTaskIds: ["blocker"] });
  const later = task("later", { startDate: "2027-01-08" });
  const ordered = [held, later, ...["c", "d", "e", "f", "g"].map((id) => task(id))];

  it("starts Your tasks with the first not waiting on anything, then four more", () => {
    const list = sprintTaskList(ordered, true, [...ordered, blocker], "2027-01-05");
    expect(list.next?.id).toBe("c");
    expect(ids(list.rows)).toEqual(["held", "later", "d", "e"]);
    expect(list.total).toBe(7);
  });

  it("shows All tasks' first five, with no Next", () => {
    const list = sprintTaskList(ordered, false, [...ordered, blocker], "2027-01-05");
    expect(list.next).toBeNull();
    expect(ids(list.rows)).toEqual(["held", "later", "c", "d", "e"]);
  });
});

describe("Epics in this sprint", () => {
  const project = (id: string): Project => ({ id, name: id.toUpperCase(), areaIds: [], isWorkRole: false, marketRateMin: null, marketRateMax: null, shared: true, role: "staff", settings: null, workspaceId: "pmi", priorityLevelId: null });
  const directory = new TaskDirectory({ projects: [project("maf")] });
  const epic = (id: string, fields: Partial<Epic> = {}): Epic => ({
    id,
    workspaceId: "pmi",
    name: id,
    description: null,
    ownerUserId: "me",
    projectId: "maf",
    deskId: null,
    status: "Open",
    taskIds: [],
    createdAt: "2026-12-01T00:00:00Z",
    closedAt: null,
    fromTaskId: null,
    blockedByTaskIds: [],
    ...fields,
  });
  const tasks = [
    // brand: 3 of 4 done, closest to done.
    ...["b1", "b2", "b3"].map((id) => task(id, { epicId: "brand", completed: true, status: "Done", completedAt: at(2) })),
    task("b4", { epicId: "brand" }),
    // trust: 1 of 4, moving, with 3 in the sprint (its done one too).
    task("t1", { epicId: "trust", completed: true, status: "Done", completedAt: at(2) }),
    task("t2", { epicId: "trust" }),
    task("t3", { epicId: "trust" }),
    task("t4", { epicId: "trust", place: "backlog" }),
    // insure: waiting, even though it's further along than trust.
    task("i1", { epicId: "insure", completed: true, status: "Done", completedAt: at(2) }),
    task("i2", { epicId: "insure", blockedByTaskIds: ["art"] }),
    task("art", { place: "backlog" }),
    // board: every task done, and done in this sprint.
    task("m1", { epicId: "board", completed: true, status: "Done", completedAt: at(3) }),
    task("m2", { epicId: "board", completed: true, status: "Done", completedAt: at(4) }),
    // archive: nothing in this sprint.
    task("a1", { epicId: "archive", place: "backlog" }),
    // pen: another Project's, not on MAF's page.
    task("p1", { epicId: "pen", projectId: "pen" }),
  ];
  const epics = [
    epic("trust"),
    epic("brand"),
    epic("insure"),
    epic("board"),
    epic("archive"),
    epic("pen", { projectId: "pen" }),
    epic("photos", { status: "Closed", closedAt: at(5) }),
    epic("old", { status: "Closed", closedAt: at(1, 11, 2026) }),
  ];
  const mafTasks = tasks.filter((each) => each.projectId === "maf");

  it("shows each epic with a task in the sprint once, in the first group that fits", () => {
    const shown = sprintEpics(epics, (each) => each.projectId === "maf", mafTasks, tasks, SPRINT, directory, "2027-01-05");
    expect(shown.groups.map((group) => [group.key, ids(group.epics.map((row) => row.epic))])).toEqual([
      ["closest", ["brand"]],
      ["moving", ["trust"]],
      ["waiting", ["insure"]],
      ["done", ["board"]],
    ]);
    expect(shown.groups[1].epics[0].inSprint).toBe(3);
    expect(ids(shown.closed.map((row) => row.epic))).toEqual(["photos"]);
    expect(ids(shown.others.map((row) => row.epic))).toEqual(["archive"]);
  });

  it("puts an epic whose tasks are all done under All tasks done, ahead of Waiting", () => {
    const done = task("x1", { epicId: "x", completed: true, status: "Done", completedAt: at(2) });
    const held = task("x2", { epicId: "x", blockedByTaskIds: ["art"] });
    const art = task("art", { place: "backlog" });
    const waiting = sprintEpics([epic("x")], () => true, [done, held], [done, held, art], SPRINT, directory, "2027-01-05");
    expect(waiting.groups.map((group) => group.key)).toEqual(["waiting"]);
    const finished = { ...held, completed: true, completedAt: at(4), status: "Done" as const };
    const allDone = sprintEpics([epic("x")], () => true, [done, finished], [done, finished, art], SPRINT, directory, "2027-01-05");
    expect(allDone.groups.map((group) => [group.key, group.epics[0].inSprint])).toEqual([["done", 2]]);
  });

  it("counts a task done in the sprint's days wherever it was, as the List does", () => {
    const doneFromBacklog = task("y1", { epicId: "y", place: "backlog", completed: true, status: "Done", completedAt: at(3) });
    const doneLastSprint = task("y2", { epicId: "y", place: "backlog", completed: true, status: "Done", completedAt: at(20, 11, 2026) });
    const shown = sprintEpics([epic("y")], () => true, [doneFromBacklog, doneLastSprint], [doneFromBacklog, doneLastSprint], SPRINT, directory, "2027-01-05");
    expect(shown.groups.map((group) => [group.key, group.epics[0].inSprint])).toEqual([["done", 1]]);
  });

  it("is empty on a page with nothing in the sprint", () => {
    const shown = sprintEpics(epics, () => true, [], tasks, SPRINT, directory, "2027-01-05");
    expect(shown.groups).toEqual([]);
  });

  it("describes each row and the others", () => {
    expect(sprintEpicDetail("MAF", "You", 2)).toBe("MAF · Owner: You · 2 in this sprint");
    expect(otherEpicsLine(2)).toBe("2 other open mini-projects have nothing in this sprint.");
    expect(otherEpicsLine(1)).toBe("1 other open mini-project has nothing in this sprint.");
    expect(otherEpicsLine(0)).toBeNull();
  });
});

describe("what a Viewer sees on the sprint dashboards", () => {
  const project = (role: Project["role"]): Project => ({ id: "maf", name: "MAF", areaIds: [], isWorkRole: false, marketRateMin: null, marketRateMax: null, shared: true, role, settings: null, workspaceId: "pmi", priorityLevelId: null });
  const mafTask = task("a");

  it("offers Plan this sprint and marking done only to someone who can edit tasks", () => {
    // The dashboard shows Plan this sprint with can(role, "tasks", "edit"), and a row's done button with directory.may.
    for (const role of ["viewer", "finance"] as const) {
      expect(can(role, "tasks", "edit")).toBe(false);
      expect(new TaskDirectory({ projects: [project(role)] }).may(mafTask, "tasks", "edit")).toBe(false);
    }
    for (const role of ["owner", "manager", "staff", "partner"] as const) {
      expect(can(role, "tasks", "edit")).toBe(true);
      expect(new TaskDirectory({ projects: [project(role)] }).may(mafTask, "tasks", "edit")).toBe(true);
    }
  });
});

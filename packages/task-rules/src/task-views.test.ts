import { describe, expect, it } from "vitest";
import type { Project, ProjectMember, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { archiveOf, deadlineChip, groupTasks, heldOrder, recentSince, recentlyDone, sortTasks, taskWhere } from "./task-views";

const TODAY = "2026-12-18";

const project = (id: string, name: string, shared: boolean): Project => ({
  id,
  name,
  areaIds: [],
  isWorkRole: false,
  marketRateMin: null,
  marketRateMax: null,
  shared,
  role: shared ? "staff" : null,
  settings: null,
  workspaceId: null,
  priorityLevelId: null,
});
const member = (userId: string, displayName: string): ProjectMember => ({ userId, role: "staff", email: null, displayName, joinedAt: null, via: "project" });

const directory = new TaskDirectory({
  projects: [project("maf", "MAF", true), project("pen", "PEN", true), project("home", "Home jobs", false)],
  members: new Map([["maf", [member("sam", "Sam"), member("dana", "dana")]]]),
  levels: [
    { id: "safety", name: "Safety", order: 1 },
    { id: "physio", name: "Physiological", order: 0 },
  ],
});

const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, name: id, projectId: null, areaIds: [], assignedToUserId: null, deadline: null, importance: null, priorityLevelId: null, completed: false, createdAt: null, updatedAt: null, completedAt: null, ...fields }) as Task;

const tasks = [
  task("p2-late", { importance: 2, deadline: "2026-12-30", createdAt: "2026-12-01" }),
  task("p1", { importance: 1, deadline: "2026-12-22", createdAt: "2026-12-03" }),
  task("none", { createdAt: "2026-12-02" }),
  task("p2-soon", { importance: 2, deadline: "2026-12-19", createdAt: "2026-12-04" }),
  task("physio", { importance: 9, priorityLevelId: "physio", createdAt: "2026-11-30" }),
];
const ids = (list: Task[]) => list.map((one) => one.id);

describe("sorting tasks", () => {
  it("by priority keeps ladder levels together, P1 first, then soonest", () => {
    expect(ids(sortTasks(tasks, "priority", directory))).toEqual(["physio", "p1", "p2-soon", "p2-late", "none"]);
  });

  it("by deadline either way, no deadline always last", () => {
    expect(ids(sortTasks(tasks, "soonest", directory))).toEqual(["p2-soon", "p1", "p2-late", "none", "physio"]);
    expect(ids(sortTasks(tasks, "furthest", directory))).toEqual(["p2-late", "p1", "p2-soon", "none", "physio"]);
  });

  it("by when they were added", () => {
    expect(ids(sortTasks(tasks, "newest", directory))).toEqual(["p2-soon", "p1", "none", "p2-late", "physio"]);
    expect(ids(sortTasks(tasks, "oldest", directory))).toEqual(["physio", "p2-late", "none", "p1", "p2-soon"]);
  });
});

describe("grouping tasks", () => {
  const filed = [
    task("a", { projectId: "pen", assignedToUserId: "sam" }),
    task("b", { projectId: "maf", assignedToUserId: "sam" }),
    task("c"),
    task("d", { projectId: "maf" }),
    task("e", { projectId: "home" }),
  ];

  it("by project, Not filed yet last", () => {
    expect(groupTasks(filed, "project", directory).map((group) => `${group.name}: ${ids(group.tasks)}`)).toEqual(["Home jobs: e", "MAF: b,d", "PEN: a", "Not filed yet: c"]);
  });

  it("by person: yours as You, Nobody yet last", () => {
    // Sam isn't on PEN's member list, so that task's assignee is unknown: yours to see as You.
    expect(groupTasks(filed, "person", directory).map((group) => `${group.name}: ${ids(group.tasks)}`)).toEqual(["Sam: b", "You: a,c,e", "Nobody yet: d"]);
  });

  it("by desk, No desk last, naming only the desks the page knows", () => {
    const desks = new Map([["trust", "Trust formation"]]);
    const onDesks = [task("t", { projectId: "maf", deskId: "trust" }), task("u", { projectId: "maf", deskId: "gone" }), task("v", { projectId: "maf" })];
    expect(groupTasks(onDesks, "desk", directory, desks).map((group) => `${group.name}: ${ids(group.tasks)}`)).toEqual(["Trust formation: t", "No desk: u,v"]);
  });

  it("in one group, or none when empty", () => {
    expect(groupTasks(filed, "none", directory).map((group) => group.tasks.length)).toEqual([5]);
    expect(groupTasks([], "none", directory)).toEqual([]);
  });
});

describe("a task's row", () => {
  it("says where it lives and who has it", () => {
    expect(taskWhere(task("x", { projectId: "maf", assignedToUserId: "dana" }), directory)).toBe("MAF · dana");
    expect(taskWhere(task("x", { projectId: "maf" }), directory)).toBe("MAF");
    expect(taskWhere(task("x"), directory)).toBe("Not filed yet");
    expect(taskWhere(task("x", { projectId: "maf", deskId: "trust", assignedToUserId: "sam" }), directory, new Map([["trust", "Trust formation"]]))).toBe("MAF · Trust formation · Sam");
  });

  it("has a deadline chip: red overdue, yellow today, No deadline when none", () => {
    expect(deadlineChip(task("x", { deadline: "2026-12-16" }), TODAY)).toEqual({ label: "Overdue · Dec 16", tone: "overdue" });
    expect(deadlineChip(task("x", { deadline: "2026-12-18" }), TODAY)).toEqual({ label: "Due today", tone: "today" });
    expect(deadlineChip(task("x", { deadline: "2026-12-19" }), TODAY)).toEqual({ label: "Due tomorrow", tone: "plain" });
    expect(deadlineChip(task("x"), TODAY)).toEqual({ label: "No deadline", tone: "plain" });
    expect(deadlineChip(task("x", { completed: true, updatedAt: "2026-12-09T10:00:00Z" }), TODAY).label).toBe("Done Dec 9");
  });
});

it("shows Kanban's Done column the last two weeks, counting the rest", () => {
  const done = [task("new", { updatedAt: "2026-12-10T00:00:00Z" }), task("old", { updatedAt: "2026-11-20T00:00:00Z" }), task("unknown")];
  const { recent, older } = recentlyDone(done, recentSince(TODAY), TODAY);
  expect(ids(recent)).toEqual(["new", "unknown"]);
  expect(older).toBe(1);
});

it("dates a finished task by this device's day, not UTC's", () => {
  // Late in the evening here can already be tomorrow in UTC.
  const lateTonight = new Date(2026, 11, 18, 23, 30).toISOString();
  expect(deadlineChip(task("x", { completed: true, completedAt: lateTonight }), TODAY).label).toBe("Done Dec 18");
});

it("finishes by completedAt when it has one", () => {
  const done = task("x", { completed: true, completedAt: "2026-12-12T09:00:00Z", updatedAt: "2026-12-17T09:00:00Z" });
  expect(deadlineChip(done, TODAY).label).toBe("Done Dec 12");
});

it("archives what was finished before the last two weeks, past the person's period apart", () => {
  const done = [
    task("recent", { completedAt: "2026-12-10T00:00:00Z" }),
    task("month", { completedAt: "2026-11-25T00:00:00Z" }),
    task("spring", { completedAt: "2026-04-01T00:00:00Z" }),
    task("autumn", { completedAt: "2026-10-01T00:00:00Z" }),
  ];
  const sixMonths = archiveOf(done, "6m", TODAY);
  expect(ids(sixMonths.kept)).toEqual(["month", "autumn"]);
  expect(ids(sixMonths.past)).toEqual(["spring"]);
  expect(ids(archiveOf(done, "1m", TODAY).past)).toEqual(["autumn", "spring"]);
  expect(archiveOf(done, "forever", TODAY).past).toEqual([]);
});

describe("a held order", () => {
  const ids = (tasks: Task[]) => tasks.map((each) => each.id);
  it("keeps rows where they were, adds new ones after, drops gone ones, and lets go when nothing is held", () => {
    const resorted = [task("b"), task("new"), task("a")];
    expect(ids(heldOrder(resorted, ["a", "gone", "b"]))).toEqual(["a", "b", "new"]);
    expect(ids(heldOrder(resorted, null))).toEqual(["b", "new", "a"]);
  });
});

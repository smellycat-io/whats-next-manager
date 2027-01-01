import { describe, expect, it } from "vitest";
import type { Epic, Project, ProjectMember, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { epicChoices, epicPlaceKey, epicSummary, epicTasks, epicsIn, inSharedOrder, progressLabel, waitingLabel } from "./epics";

const project = (id: string): Project => ({ id, name: id.toUpperCase(), areaIds: [], isWorkRole: false, marketRateMin: null, marketRateMax: null, shared: true, role: "staff", settings: null, workspaceId: "pmi", priorityLevelId: null });
const member = (userId: string, displayName: string): ProjectMember => ({ userId, role: "staff", email: null, displayName, joinedAt: null, via: "project" });
const directory = new TaskDirectory({ projects: [project("maf"), project("pen")], members: new Map([["maf", [member("sam", "Sam")]]]) });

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
const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, name: id, projectId: "maf", epicId: "trust", completed: false, status: "To Do", blockedByTaskIds: [], startDate: null, assignedToUserId: null, subtasks: [], createdAt: "2026-12-01T00:00:00Z", ...fields }) as Task;
const ids = (list: { id: string }[]) => list.map((each) => each.id);

describe("an epic's shared order", () => {
  it("puts the tasks it places first, in its order, then the rest oldest first, so a task moved in comes last", () => {
    const tasks = [task("fees", { createdAt: "2026-12-03" }), task("trustees", { createdAt: "2026-12-02" }), task("form", { createdAt: "2026-12-04" }), task("moved-in", { createdAt: "2026-11-01" })];
    expect(ids(inSharedOrder(tasks, ["form", "gone", "trustees"]))).toEqual(["form", "trustees", "moved-in", "fees"]);
    expect(ids(inSharedOrder(tasks, undefined))).toEqual(["moved-in", "trustees", "fees", "form"]);
  });

  it("holds only the epic's own tasks", () => {
    const tasks = [task("a"), task("other", { epicId: "website" }), task("none", { epicId: null }), task("b")];
    expect(ids(epicTasks(epic("trust", { taskIds: ["b", "a"] }), tasks))).toEqual(["b", "a"]);
  });
});

describe("where an epic stands", () => {
  const trust = epic("trust", { taskIds: ["trustees", "documents", "fees", "form"] });
  // Find trustees is done; the documents wait on Sam's legal review, outside the epic; fees wait on the documents.
  const review = task("review", { name: "Legal review", epicId: null, assignedToUserId: "sam" });
  const tasks = [
    task("trustees", { completed: true, status: "Done", subtasks: [{ id: "s", name: "Ask Ena", status: "Done", completed: true, importance: null, deadline: null }] }),
    task("documents", { name: "Finalize the trust documents", blockedByTaskIds: ["review"] }),
    task("fees", { name: "Pay the fees", blockedByTaskIds: ["documents"] }),
    task("form", { name: "File the form" }),
    review,
  ];

  it("counts tasks, not subtasks, and says it as '1 of 4 done'", () => {
    const summary = epicSummary(trust, epicTasks(trust, tasks), tasks, directory);
    expect(summary.progress).toEqual({ done: 1, total: 4 });
    expect(progressLabel(summary.progress)).toBe("1 of 4 done");
    expect(progressLabel({ done: 0, total: 0 })).toBe("No tasks yet");
  });

  it("takes the first open task in its order that isn't waiting as the next step", () => {
    expect(epicSummary(trust, epicTasks(trust, tasks), tasks, directory).next?.id).toBe("form");
  });

  it("says who the first held-up task is waiting on, and for what", () => {
    const { waiting } = epicSummary(trust, epicTasks(trust, tasks), tasks, directory);
    expect(waiting?.task?.id).toBe("documents");
    expect(waitingLabel(waiting!)).toBe("Waiting on Sam for Legal review");
    const unled = tasks.map((each) => (each.id === "review" ? { ...each, assignedToUserId: null } : each));
    expect(waitingLabel(epicSummary(trust, epicTasks(trust, unled), unled, directory).waiting!)).toBe("Waiting on Legal review");
  });

  it("names what the task it was turned from waited on first, until that's done", () => {
    const fromTask = { ...trust, fromTaskId: "old", blockedByTaskIds: ["review"] };
    const { waiting } = epicSummary(fromTask, epicTasks(fromTask, tasks), tasks, directory);
    expect(waiting?.task).toBeNull();
    expect(waitingLabel(waiting!)).toBe("Waiting on Sam for Legal review");
    const reviewed = tasks.map((each) => (each.id === "review" ? { ...each, completed: true } : each));
    expect(epicSummary(fromTask, epicTasks(fromTask, reviewed), reviewed, directory).waiting?.blocker.id).not.toBe("review");
  });

  it("has no next step or waiting line once a blocker is done and everything else is", () => {
    const allDone = tasks.map((each) => ({ ...each, completed: true, status: "Done" as const }));
    const summary = epicSummary(trust, epicTasks(trust, allDone), allDone, directory);
    expect([summary.next, summary.waiting]).toEqual([null, null]);
    expect(summary.canClose).toBe(true);
  });

  it("suggests closing only an open epic with tasks, all done", () => {
    const done = [task("a", { completed: true })];
    expect(epicSummary(trust, done, done, directory).canClose).toBe(true);
    expect(epicSummary(trust, [], [], directory).canClose).toBe(false);
    expect(epicSummary({ ...trust, status: "Closed" }, done, done, directory).canClose).toBe(false);
    expect(epicSummary(trust, epicTasks(trust, tasks), tasks, directory).canClose).toBe(false);
  });
});

describe("epics in a place, and the picker", () => {
  const epics = [epic("trust"), epic("site", { projectId: null, deskId: "research" }), epic("insure", { projectId: "pen", deskId: "research" }), epic("old", { status: "Closed" })];

  it("lists a Project's epics, a desk's, and the Workspace's own (no project)", () => {
    expect(ids(epicsIn(epics, { kind: "project", id: "maf" }))).toEqual(["trust", "old"]);
    expect(ids(epicsIn(epics, { kind: "desk", id: "research" }))).toEqual(["site", "insure"]);
    expect(ids(epicsIn(epics, { kind: "workspace" }))).toEqual(["site"]);
    expect([epicPlaceKey({ kind: "project", id: "maf" }), epicPlaceKey({ kind: "desk", id: "research" }), epicPlaceKey({ kind: "workspace" })]).toEqual(["project:maf", "desk:research", "workspace"]);
  });

  it("offers open epics of the task's project or of none, and keeps the one it's in", () => {
    expect(ids(epicChoices(epics, { projectId: "maf", epicId: null }))).toEqual(["trust", "site"]);
    expect(ids(epicChoices(epics, { projectId: "pen", epicId: "old" }))).toEqual(["site", "insure", "old"]);
  });
});

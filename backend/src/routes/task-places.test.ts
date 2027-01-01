import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/**
 * Where a Workspace Project's tasks are (LIST.md): PMI's calendar has
 * sprint 1 from December 28 to January 10, sprint 2 from January 11 to 24,
 * and Q1 2027 has no plan.
 */
const app = createApp();
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const MAF = "/projects/maf";

beforeEach(() => {
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI", sprintAnchor: "2026-12-28" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#sam", type: "MEMBER", role: "staff" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#fin", type: "MEMBER", role: "finance" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pmi" },
    { pk: "PROJECT#maf", sk: "TASK#doing", type: "TASK", name: "Doing", projectId: "maf", status: "In Progress", completed: false, place: "sprint:2026-12-28" },
    { pk: "PROJECT#maf", sk: "TASK#old", type: "TASK", name: "From before places", projectId: "maf", status: "To Do", completed: false },
    { pk: "PROJECT#solo", sk: "METADATA", type: "PROJECT", name: "Solo" },
    { pk: "PROJECT#solo", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    { pk: `USER#${TEST_USER_ID}`, sk: "PROJECT_MEMBERSHIP#solo", type: "PROJECT_MEMBERSHIP" },
  ]);
});
afterEach(() => vi.useRealTimers());

const stored = (id: string) => allItems().find((item) => item.sk === `TASK#${id}`)!;
const tasksOn = async (today?: string) => (await request(app).get(`${MAF}/tasks${today ? `?today=${today}` : ""}`)).body as { id: string; place: string; status: string; rolledOverFrom: string | null }[];
const read = async (id: string, today?: string) => (await tasksOn(today)).find((task) => task.id === id)!;

describe("a Workspace Project's tasks, as the API serves them", () => {
  it("each have a place, and one saved before places reads by the first rule that fits", async () => {
    expect(await read("old", "2027-01-05")).toMatchObject({ place: "sprint:2026-12-28", status: "To Do", rolledOverFrom: null });
  });

  it("roll over on the person's own day: at 6 pm in Salt Lake City on the sprint's last day, it's still running", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-10T18:00:00-07:00"));
    expect(await read("doing", "2027-01-10")).toMatchObject({ place: "sprint:2026-12-28", status: "In Progress" });
    // Without a day, as the Claude connector asks, it's UTC's, where January 11 has begun.
    expect(await read("doing")).toMatchObject({ place: "sprint-backlog:2027-01-11", status: "Backlog", rolledOverFrom: "2026-12-28" });
    expect(stored("doing").place).toBe("sprint:2026-12-28");
  });

  it("read by status filter as they read, rolled over ones as Backlog", async () => {
    const backlog = (await request(app).get(`${MAF}/tasks?status=Backlog&today=2027-01-11`)).body as { id: string }[];
    expect(backlog.map((task) => task.id)).toContain("doing");
  });

  it("refuse a day that isn't one", async () => {
    await request(app).get(`${MAF}/tasks?today=tomorrow`).expect(400);
  });
});

describe("saving a Workspace Project's task moves it (LIST.md, Moving a task and Deadlines)", () => {
  it("places a new one: with a deadline in its sprint as To Do, one due after the next sprint in the Backlog", async () => {
    const soon = await request(app).post(`${MAF}/tasks?today=2027-01-05`).send({ name: "Soon", deadline: "2027-01-20" });
    expect(soon.body).toMatchObject({ place: "sprint:2027-01-11", status: "To Do" });
    const later = await request(app).post(`${MAF}/tasks?today=2027-01-05`).send({ name: "Later", status: "To Do", deadline: "2027-02-03" });
    expect(later.body).toMatchObject({ place: "backlog", status: "Backlog" });
    expect(stored(later.body.id)).toMatchObject({ place: "sprint:2027-01-25", status: "Backlog" });
    const plain = await request(app).post(`${MAF}/tasks?today=2027-01-05`).send({ name: "Plain" });
    expect(plain.body).toMatchObject({ place: "backlog", status: "Backlog" });
  });

  it("moves it by status, wherever the status is changed", async () => {
    const saved = await request(app).put(`${MAF}/tasks/doing?today=2027-01-05`).send({ status: "Backlog" });
    expect(saved.body).toMatchObject({ place: "sprint-backlog:2026-12-28", status: "Backlog" });
    expect(stored("doing")).toMatchObject({ place: "sprint-backlog:2026-12-28", status: "Backlog" });
  });

  it("keeps an In Progress task in this sprint when its deadline moves later", async () => {
    const saved = await request(app).put(`${MAF}/tasks/doing?today=2027-01-05`).send({ deadline: "2027-01-20" });
    expect(saved.body).toMatchObject({ place: "sprint:2026-12-28", status: "In Progress", deadline: "2027-01-20" });
  });

  it("puts one whose deadline lands in a planned sprint in its open questions", async () => {
    // Sprint planning isn't built, so a planned sprint is seeded.
    resetTable([...allItems(), { pk: "PROJECT#maf", sk: "SPRINT#2027-01-11", type: "SPRINT", planned: true }]);
    const saved = await request(app).put(`${MAF}/tasks/old?today=2027-01-05`).send({ deadline: "2027-01-15" });
    expect(saved.body).toMatchObject({ place: "questions:2027-01-11", status: "Backlog" });
  });

  it("marks it done where it is", async () => {
    await request(app).put(`${MAF}/tasks/doing?today=2027-01-05`).send({ status: "Done", completed: true }).expect(200);
    expect(stored("doing")).toMatchObject({ place: "sprint:2026-12-28", completed: true });
  });

  it("answers an open question into the sprint or its backlog, and puts it back for Undo", async () => {
    resetTable([...allItems(), { pk: "PROJECT#maf", sk: "TASK#asked", type: "TASK", name: "Asked", projectId: "maf", status: "Backlog", completed: false, deadline: "2027-01-08", place: "questions:2026-12-28" }]);
    const into = await request(app).put(`${MAF}/tasks/asked?today=2027-01-05`).set(as("sam")).send({ place: "sprint:2026-12-28" });
    expect(into.body).toMatchObject({ place: "sprint:2026-12-28", status: "To Do" });
    await request(app).put(`${MAF}/tasks/asked?today=2027-01-05`).send({ place: "questions:2026-12-28" }).expect(200);
    expect(stored("asked")).toMatchObject({ place: "questions:2026-12-28", status: "Backlog" });
    await request(app).put(`${MAF}/tasks/asked?today=2027-01-05`).send({ place: "sprint-backlog:2026-12-28" }).expect(200);
    expect(stored("asked")).toMatchObject({ place: "sprint-backlog:2026-12-28", status: "Backlog" });
  });

  it("puts a rolled-over open question back where it rolled over from, for Undo, so it still says so", async () => {
    resetTable([...allItems(), { pk: "PROJECT#maf", sk: "TASK#rolled", type: "TASK", name: "Rolled", projectId: "maf", status: "To Do", completed: false, deadline: "2027-01-15", place: "sprint:2026-12-28" }]);
    const read = await request(app).put(`${MAF}/tasks/rolled?today=2027-01-12`).send({ place: "sprint:2027-01-11" });
    expect(read.body).toMatchObject({ place: "sprint:2027-01-11", status: "To Do", rolledOverFrom: null });
    const undone = await request(app).put(`${MAF}/tasks/rolled?today=2027-01-12`).send({ place: "sprint:2026-12-28" }).expect(200);
    expect(undone.body).toMatchObject({ place: "questions:2027-01-11", status: "Backlog", rolledOverFrom: "2026-12-28" });
  });

  it("takes only a place the List shows today, on an open Workspace Project task, from whoever can edit tasks", async () => {
    const put = (path: string, place: string) => request(app).put(`${path}?today=2027-01-05`).send({ place });
    // An ended sprint's backlog, one past the next in an unplanned quarter, a planning quarter, and not a place.
    await put(`${MAF}/tasks/old`, "sprint-backlog:2026-12-14").expect(400);
    await put(`${MAF}/tasks/old`, "sprint:2027-01-25").expect(400);
    await put(`${MAF}/tasks/old`, "quarter:2026-12-28").expect(400);
    await put(`${MAF}/tasks/old`, "someday").expect(400);
    await request(app).put(`${MAF}/tasks/doing?today=2027-01-05`).send({ status: "Done", completed: true }).expect(200);
    await put(`${MAF}/tasks/doing`, "backlog").expect(400);
    await request(app).put(`${MAF}/tasks/old?today=2027-01-05`).set(as("fin")).send({ place: "backlog" }).expect(403);
    const solo = await request(app).post("/projects/solo/tasks").send({ name: "Alone" });
    await put(`/projects/solo/tasks/${solo.body.id}`, "backlog").expect(400);
  });

  it("leaves a Project outside a Workspace without places", async () => {
    const made = await request(app).post("/projects/solo/tasks?today=2027-01-05").send({ name: "Alone", status: "To Do" });
    expect(made.body).toMatchObject({ status: "To Do", place: null });
  });
});

describe("a Workspace Project's sprints (LIST.md, Who plans what)", () => {
  it("take a goal from whoever can edit its tasks, on a real sprint start, and start unplanned", async () => {
    const saved = await request(app).put(`${MAF}/sprints/2027-01-11`).set(as("sam")).send({ goal: " Trust\nfiled " });
    expect(saved.body).toEqual({ startDate: "2027-01-11", goal: "Trust filed", planned: false, plannedBy: null, plannedAt: null, teamApproved: false });
    await request(app).put(`${MAF}/sprints/2027-01-12`).send({ goal: "Off by one" }).expect(400);
    await request(app).put(`${MAF}/sprints/2027-01-11`).set(as("fin")).send({ goal: "Mine" }).expect(403);
    expect((await request(app).get(`${MAF}/sprints?from=2027-01-01&to=2027-03-28`).set(as("fin"))).body).toHaveLength(1);
  });

  it("keep no item once the goal is cleared, unless the sprint is planned", async () => {
    await request(app).put(`${MAF}/sprints/2027-01-11`).send({ goal: "Trust filed" }).expect(200);
    await request(app).put(`${MAF}/sprints/2027-01-11`).send({ goal: "" }).expect(200);
    expect(allItems().some((item) => item.sk === "SPRINT#2027-01-11")).toBe(false);
    resetTable([...allItems(), { pk: "PROJECT#maf", sk: "SPRINT#2027-01-11", type: "SPRINT", goal: "Trust filed", planned: true, updatedAt: "x" }]);
    const cleared = await request(app).put(`${MAF}/sprints/2027-01-11`).send({ goal: " " });
    expect(cleared.body).toMatchObject({ goal: null, planned: true });
  });

  it("are only a Workspace Project's, and don't touch the Workspace's own goals", async () => {
    await request(app).get("/projects/solo/sprints").expect(404);
    await request(app).put(`${MAF}/sprints/2027-01-11`).send({ goal: "Trust filed" }).expect(200);
    expect((await request(app).get("/workspaces/pmi/sprints")).body).toEqual([]);
  });
});

describe("a Workspace Project's shared orders (LIST.md, Order)", () => {
  it("keep one order per place, for the whole team", async () => {
    await request(app).put(`${MAF}/place-orders/sprint:2026-12-28`).set(as("sam")).send({ taskIds: ["old", "doing"] }).expect(200);
    await request(app).put(`${MAF}/place-orders/backlog`).send({ taskIds: ["x"] }).expect(200);
    expect((await request(app).get(`${MAF}/place-orders`).set(as("fin"))).body).toEqual({ "sprint:2026-12-28": ["old", "doing"], backlog: ["x"] });
  });

  it("keep what others added since the order was read", async () => {
    await request(app).put(`${MAF}/place-orders/sprint:2026-12-28`).send({ taskIds: ["a", "b"] }).expect(200);
    const saved = await request(app).put(`${MAF}/place-orders/sprint:2026-12-28`).send({ taskIds: ["c", "a"] });
    expect(saved.body.taskIds).toEqual(["c", "a", "b"]);
  });

  it("are only for a real place that has an order, set by whoever can edit tasks", async () => {
    for (const place of ["sprint:2027-01-12", "questions:2027-01-11", "quarter:2027-01-11", "nowhere"]) await request(app).put(`${MAF}/place-orders/${place}`).send({ taskIds: [] }).expect(400);
    await request(app).put(`${MAF}/place-orders/backlog`).set(as("fin")).send({ taskIds: [] }).expect(403);
    await request(app).put("/projects/solo/place-orders/backlog").send({ taskIds: [] }).expect(404);
  });
});

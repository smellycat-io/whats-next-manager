import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { invokeReplyFunction } from "../manager/reply-function";
import { notifySprintPlanned } from "../notify/sprint-planned";
import { sendWebPush } from "../notify/web-push";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: vi.fn(async () => undefined), askForImportanceGuess: vi.fn(async () => undefined) }));
vi.mock("../notify/web-push", () => ({ webPushKeys: vi.fn(async () => ({ publicKey: "public-key", privateKey: "private", subject: "mailto:team@example.com" })), sendWebPush: vi.fn(async () => true) }));

/**
 * Planning a Project's sprint (SPRINT-PLANNING.md): PMI's calendar has
 * sprint 1 from December 28 to January 10 and sprint 2 from January 11 to 24.
 */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const MAF = "/projects/maf";
const member = (userId: string, role: string, displayName: string) => [
  { pk: "WORKSPACE#pmi", sk: `MEMBER#${userId}`, type: "MEMBER", role, email: `${userId}@example.com`, displayName },
  { pk: `USER#${userId}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" },
];
const on = (day: number) => vi.setSystemTime(new Date(2027, 0, day, 12));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  on(5);
  vi.mocked(invokeReplyFunction).mockClear();
  vi.mocked(sendWebPush).mockClear();
  process.env.MANAGER_REPLY_FUNCTION_NAME = "reply";
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI", sprintAnchor: "2026-12-28" },
    ...member(ME, "owner", "Elise"),
    ...member("sam", "staff", "Sam"),
    ...member("fin", "finance", "Fin"),
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pmi" },
    { pk: "PROJECT#maf", sk: "TASK#left", type: "TASK", name: "Left over", projectId: "maf", status: "To Do", completed: false, place: "sprint:2026-12-28" },
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.MANAGER_REPLY_FUNCTION_NAME;
});

// The planner's own day, as the apps send it.
const localDay = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const finish = (start: string, body: Record<string, unknown> = { planned: true, teamApproved: true, plannedOn: localDay() }, userId = ME, query = "") =>
  request(app).put(`${MAF}/sprints/${start}/planning${query}`).set(as(userId)).send(body);
const sprintItem = (start: string) => allItems().find((item) => item.sk === `SPRINT#${start}`);
const notices = () => vi.mocked(invokeReplyFunction).mock.calls.map(([job]) => job);

describe("Take out (SPRINT-PLANNING.md, Pick tasks)", () => {
  it("moves a task in the sprint to its backlog, keeping its deadline, and marks it reviewed", async () => {
    resetTable([...allItems().filter((item) => item.sk !== "TASK#left"), { pk: "PROJECT#maf", sk: "TASK#left", type: "TASK", name: "Left over", projectId: "maf", status: "To Do", completed: false, place: "sprint:2026-12-28", deadline: "2027-01-08" }]);
    await request(app).post(`${MAF}/tasks/left/move?today=2027-01-05`).send({ place: "sprint-backlog:2026-12-28", spot: null }).expect(200);
    await request(app).put(`${MAF}/tasks/left?today=2027-01-05`).send({ reviewedFor: "2026-12-28" }).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#left")).toMatchObject({ place: "sprint-backlog:2026-12-28", status: "Backlog", deadline: "2027-01-08", reviewedFor: "2026-12-28" });
  });
});

describe("finishing planning (SPRINT-PLANNING.md, Finishing planning)", () => {
  it("needs Team approved, saves who finished it and when, and tells the team once", async () => {
    expect((await finish("2026-12-28", { planned: true })).body.message).toBe("Check Team approved to finish planning");
    const done = await finish("2026-12-28").expect(200);
    expect(done.body).toMatchObject({ startDate: "2026-12-28", planned: true, plannedBy: ME, teamApproved: true });
    expect(done.body.plannedAt).toBeTruthy();
    await finish("2026-12-28").expect(200);
    expect(notices()).toEqual([{ kind: "sprint_planned_notify", projectId: "maf", startDate: "2026-12-28", actorUserId: ME }]);
  });

  it("is open to whoever can edit tasks, for this sprint or the next one in this one's last week", async () => {
    await finish("2026-12-28", undefined, "fin").expect(403);
    on(3);
    await finish("2027-01-11").expect(400);
    on(5);
    await finish("2027-01-11", undefined, "sam").expect(200);
    await finish("2027-01-25").expect(400);
  });

  it("undoes, keeping the goal and telling no one", async () => {
    await request(app).put(`${MAF}/sprints/2026-12-28`).send({ goal: "Trust filed" }).expect(200);
    await finish("2026-12-28").expect(200);
    vi.mocked(invokeReplyFunction).mockClear();
    const undone = await finish("2026-12-28", { planned: false }).expect(200);
    expect(undone.body).toMatchObject({ goal: "Trust filed", planned: false, plannedBy: null });
    await finish("2027-01-11", { planned: false }).expect(400);
    expect(notices()).toEqual([]);
  });

  it("keeps no item for an undone sprint with no goal", async () => {
    await finish("2026-12-28").expect(200);
    await finish("2026-12-28", { planned: false }).expect(200);
    expect(sprintItem("2026-12-28")).toBeUndefined();
  });

  it("needs the planner's own day, and no further than a day from today", async () => {
    expect((await finish("2026-12-28", { planned: true, teamApproved: true })).status).toBe(400);
    expect((await finish("2026-12-28", { planned: true, teamApproved: true, plannedOn: "2026-12-30" })).status).toBe(400);
  });

  it("counts a sprint planned at 6 pm in Salt Lake City on the day before it as planned early", async () => {
    // January 10, 6 pm MST is already January 11 in UTC.
    vi.setSystemTime(new Date(Date.UTC(2027, 0, 11, 1)));
    const done = await finish("2027-01-11", { planned: true, teamApproved: true, plannedOn: "2027-01-10" }, ME, "?today=2027-01-10").expect(200);
    expect(done.body).toMatchObject({ plannedOn: "2027-01-10", plannedAt: "2027-01-11T01:00:00.000Z" });
    on(12);
    const tasks = (await request(app).get(`${MAF}/tasks?today=2027-01-12`)).body as { id: string; place: string }[];
    expect(tasks.find((task) => task.id === "left")).toMatchObject({ place: "questions:2027-01-11" });
  });

  it("puts what rolls over into a sprint planned early in its open questions", async () => {
    await finish("2027-01-11").expect(200);
    on(12);
    const tasks = (await request(app).get(`${MAF}/tasks?today=2027-01-12`)).body as { id: string; place: string }[];
    expect(tasks.find((task) => task.id === "left")).toMatchObject({ place: "questions:2027-01-11" });
  });
});

describe("the Reviewed mark (SPRINT-PLANNING.md, Pick tasks)", () => {
  it("is saved for one of the Workspace's sprints, and taken off with null", async () => {
    await request(app).put(`${MAF}/tasks/left`).send({ reviewedFor: "2027-01-11" }).expect(200);
    expect((await request(app).get(`${MAF}/tasks?today=2027-01-05`)).body[0].reviewedFor).toBe("2027-01-11");
    await request(app).put(`${MAF}/tasks/left`).send({ reviewedFor: "2027-01-12" }).expect(400);
    await request(app).put(`${MAF}/tasks/left`).send({ reviewedFor: null }).expect(200);
    expect((await request(app).get(`${MAF}/tasks?today=2027-01-05`)).body[0].reviewedFor).toBeNull();
  });
});

describe("telling the team (SPRINT-PLANNING.md, What tells the team)", () => {
  it("tells everyone on the Project but whoever finished it, with the dates and goal", async () => {
    const subscription = (name: string) => ({ endpoint: `https://push.example.com/${name}`, keys: { p256dh: "p256", auth: "auth" } });
    for (const userId of [ME, "sam", "fin"]) await request(app).post("/push/devices").set(as(userId)).send({ subscription: subscription(userId) });
    await request(app).put(`${MAF}/sprints/2026-12-28`).send({ goal: "Trust filed" }).expect(200);
    await finish("2026-12-28").expect(200);
    await notifySprintPlanned({ projectId: "maf", startDate: "2026-12-28", actorUserId: ME });
    const pushes = vi.mocked(sendWebPush).mock.calls.map(([device, message]) => ({ to: device.subscription.endpoint.split("/").pop(), title: message.title, body: message.body }));
    expect(pushes.map((push) => push.to).sort()).toEqual(["fin", "sam"]);
    expect(pushes[0]).toMatchObject({ title: "Elise finished planning MAF's sprint", body: "Dec 28 to Jan 10 · Goal: Trust filed" });
  });
});

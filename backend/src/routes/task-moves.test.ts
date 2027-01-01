import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { invokeReplyFunction } from "../manager/reply-function";
import { notifyTaskMove } from "../notify/task-moves";
import { sendWebPush } from "../notify/web-push";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: vi.fn(async () => undefined), askForImportanceGuess: vi.fn(async () => undefined) }));
vi.mock("../notify/web-push", () => ({ webPushKeys: vi.fn(async () => ({ publicKey: "public-key", privateKey: "private", subject: "mailto:team@example.com" })), sendWebPush: vi.fn(async () => true) }));

/**
 * Moving a Workspace Project's task (LIST.md, Moving a task): PMI's
 * calendar has sprint 1 from December 28 to January 10 and sprint 2 from
 * January 11 to 24. Today is January 5.
 */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const MAF = "/projects/maf";
const SPRINT_1 = "sprint:2026-12-28";
const SPRINT_2 = "sprint:2027-01-11";
const task = (id: string, fields: Record<string, unknown>) => ({ pk: "PROJECT#maf", sk: `TASK#${id}`, type: "TASK", name: id, projectId: "maf", completed: false, createdAt: `2026-12-0${id.length}`, ...fields });
const member = (userId: string, role: string, displayName: string) => [
  { pk: "WORKSPACE#pmi", sk: `MEMBER#${userId}`, type: "MEMBER", role, email: `${userId}@example.com`, displayName },
  { pk: `USER#${userId}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 5, 12));
  vi.mocked(invokeReplyFunction).mockClear();
  vi.mocked(sendWebPush).mockClear();
  process.env.MANAGER_REPLY_FUNCTION_NAME = "reply";
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI", sprintAnchor: "2026-12-28" },
    ...member(ME, "owner", "Elise"),
    ...member("sam", "staff", "Sam"),
    ...member("bo", "staff", "Bo"),
    ...member("fin", "finance", "Fin"),
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pmi" },
    task("a", { status: "To Do", place: SPRINT_1 }),
    task("bb", { status: "To Do", place: SPRINT_1 }),
    task("ccc", { status: "In Progress", place: SPRINT_1, assignedToUserId: "sam" }),
    task("due", { status: "To Do", place: SPRINT_1, deadline: "2027-01-08", assignedToUserId: "sam", involvedUserIds: ["bo"] }),
    task("later", { status: "Backlog", place: "backlog" }),
    { pk: "PROJECT#solo", sk: "METADATA", type: "PROJECT", name: "Solo" },
    { pk: "PROJECT#solo", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: `USER#${ME}`, sk: "PROJECT_MEMBERSHIP#solo", type: "PROJECT_MEMBERSHIP" },
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.MANAGER_REPLY_FUNCTION_NAME;
});

const move = (id: string, body: Record<string, unknown>, userId = ME) => request(app).post(`${MAF}/tasks/${id}/move?today=2027-01-05`).set(as(userId)).send({ spot: null, ...body });
const stored = (id: string) => allItems().find((item) => item.sk === `TASK#${id}`)!;
const orderOf = async (place: string) => ((await request(app).get(`${MAF}/place-orders`)).body as Record<string, string[]>)[place];
const notices = () => vi.mocked(invokeReplyFunction).mock.calls.map(([job]) => job);

describe("moving a task (LIST.md, Moving a task)", () => {
  it("puts it in another place at the spot it was dropped, with the status the place gives", async () => {
    const moved = await move("later", { place: SPRINT_1, spot: { after: "a" } }).expect(200);
    expect(moved.body.task).toMatchObject({ id: "later", place: SPRINT_1, status: "To Do" });
    expect(moved.body.order).toEqual({ place: SPRINT_1, taskIds: ["a", "later", "bb", "ccc", "due"] });
    await move("a", { place: "backlog" }).expect(200);
    expect(stored("a")).toMatchObject({ place: "backlog", status: "Backlog" });
    expect(notices()).toEqual([]);
  });

  it("makes In Progress To Do in a later sprint", async () => {
    await move("ccc", { place: SPRINT_2 }).expect(200);
    expect(stored("ccc")).toMatchObject({ place: SPRINT_2, status: "To Do" });
  });

  it("reorders over the order as stored, so two people moving at once keep both moves", async () => {
    await move("due", { place: SPRINT_1, spot: { before: "a" } }).expect(200);
    // Someone whose copy still had "due" last moves "bb" to the top.
    const second = await move("bb", { place: SPRINT_1, spot: { before: "a" } }).expect(200);
    expect(second.body.order.taskIds).toEqual(["due", "bb", "a", "ccc"]);
    expect(stored("bb").updatedAt).toBeUndefined();
  });

  it("saves a deadline from the pop-up with the place, logs it, and tells the Lead and Involved", async () => {
    await move("due", { place: SPRINT_2, deadline: "2027-01-24" }).expect(200);
    expect(stored("due")).toMatchObject({ place: SPRINT_2, deadline: "2027-01-24", status: "To Do" });
    expect(allItems().find((item) => item.type === "TASK_UPDATE" && item.taskId === "due")).toMatchObject({ kind: "change", text: "Due Jan 24 (was Jan 8)", actorUserId: ME });
    expect(notices()).toEqual([{ kind: "task_move_notify", projectId: "maf", taskId: "due", actorUserId: ME, deadline: { before: "2027-01-08", after: "2027-01-24" }, broughtIn: false }]);
  });

  it("keeps the old deadline where the person put the task", async () => {
    await move("due", { place: SPRINT_2 }).expect(200);
    expect(stored("due")).toMatchObject({ place: SPRINT_2, deadline: "2027-01-08" });
    expect(notices()).toEqual([]);
  });

  it("asks the team about someone else's task brought into a planned sprint, and tells them", async () => {
    resetTable([...allItems(), { pk: "PROJECT#maf", sk: "SPRINT#2027-01-11", type: "SPRINT", planned: true }]);
    const asked = await move("ccc", { place: SPRINT_2, spot: { before: "x" } }).expect(200);
    expect(asked.body).toMatchObject({ task: { place: "questions:2027-01-11", status: "Backlog" }, order: null });
    await move("later", { place: SPRINT_2 }).expect(200);
    expect(stored("later")).toMatchObject({ place: SPRINT_2, assignedToUserId: ME });
    expect(notices().map((job) => (job as { broughtIn: boolean }).broughtIn)).toEqual([true, true]);
  });

  it("puts everything back for Undo, as given, telling no one", async () => {
    await move("ccc", { place: "backlog" }).expect(200);
    await move("ccc", { place: SPRINT_1, spot: { after: "bb" }, undoStatus: "In Progress", deadline: null }).expect(200);
    expect(stored("ccc")).toMatchObject({ place: SPRINT_1, status: "In Progress" });
    expect(await orderOf(SPRINT_1)).toEqual(["a", "bb", "ccc", "due"]);
    expect(notices()).toEqual([]);
  });

  it("takes only a sprint or backlog the List shows, on an open task, from whoever can edit tasks", async () => {
    for (const place of ["questions:2027-01-11", "sprint:2027-01-12", "sprint:2027-01-25", "nowhere"]) await move("a", { place }).expect(400);
    await move("a", { place: "backlog", spot: { beside: "b" } }).expect(400);
    await move("a", { place: "backlog" }, "fin").expect(403);
    resetTable([...allItems().filter((item) => item.sk !== "TASK#a"), task("a", { status: "Done", completed: true, place: SPRINT_1 })]);
    await move("a", { place: "backlog" }).expect(400);
    await request(app).post("/projects/solo/tasks/x/move").send({ place: "backlog", spot: null }).expect(400);
  });
});

describe("telling people about a move (LIST.md, What tells the team)", () => {
  const subscription = (name: string) => ({ endpoint: `https://push.example.com/${name}`, keys: { p256dh: "p256", auth: "auth" } });
  const pushes = () => vi.mocked(sendWebPush).mock.calls.map(([device, message]) => ({ to: device.subscription.endpoint.split("/").pop(), title: message.title, body: message.body }));
  beforeEach(async () => {
    for (const userId of [ME, "sam", "bo"]) await request(app).post("/push/devices").set(as(userId)).send({ subscription: subscription(userId) });
  });

  it("tells the Lead and Involved of a new deadline, never the mover", async () => {
    await notifyTaskMove({ projectId: "maf", taskId: "due", actorUserId: "sam", deadline: { before: "2027-01-08", after: "2027-01-24" }, broughtIn: false });
    expect(pushes()).toEqual([{ to: "bo", title: "Sam moved due", body: "Due Jan 24 (was Jan 8)" }]);
  });

  it("tells the whole team about a task brought into a planned sprint", async () => {
    await notifyTaskMove({ projectId: "maf", taskId: "a", actorUserId: ME, deadline: null, broughtIn: true });
    expect(pushes().map((push) => push.to).sort()).toEqual(["bo", "sam"]);
    expect(pushes()[0]).toMatchObject({ title: "Elise brought a into the sprint", body: "Added to the sprint" });
  });
});

describe("a card dropped on a Kanban column (LIST.md, Kanban)", () => {
  beforeEach(() => resetTable([...allItems(), task("new", { status: "Unsorted", place: "backlog" }), task("held", { status: "Backlog", place: "sprint-backlog:2026-12-28" })]));

  it("saves the status and the spot in one go: Unsorted to To Do lands in this sprint", async () => {
    const moved = await move("new", { place: SPRINT_1, status: "To Do", spot: { before: "a" } }).expect(200);
    expect(moved.body.task).toMatchObject({ place: SPRINT_1, status: "To Do" });
    expect(stored("new")).toMatchObject({ place: SPRINT_1, status: "To Do" });
    expect(await orderOf(SPRINT_1)).toEqual(["new", "a", "bb", "ccc", "due"]);
  });

  it("brings a task from the sprint's backlog straight into a column", async () => {
    await move("held", { place: SPRINT_1, status: "In Progress" }).expect(200);
    expect(stored("held")).toMatchObject({ place: SPRINT_1, status: "In Progress" });
  });

  it("takes no Done, or a status with an Undo", async () => {
    await move("new", { place: SPRINT_1, status: "Done" }).expect(400);
    await move("new", { place: SPRINT_1, status: "To Do", undoStatus: "Unsorted" }).expect(400);
  });
});

describe("a status changed in a planned sprint (LIST.md, Once a sprint is planned)", () => {
  const PLANNED = { pk: "PROJECT#maf", sk: "SPRINT#2026-12-28", type: "SPRINT", planned: true };
  beforeEach(() => resetTable([...allItems(), PLANNED, task("sams", { status: "Backlog", place: "backlog", assignedToUserId: "sam" })]));
  const setStatus = (id: string, status: string) => request(app).put(`${MAF}/tasks/${id}?today=2027-01-05`).set(as(ME)).send({ status });

  it("puts someone else's task in the sprint's open questions, and the team hears", async () => {
    const changed = await setStatus("sams", "To Do").expect(200);
    expect(changed.body).toMatchObject({ place: "questions:2026-12-28", status: "Backlog", assignedToUserId: "sam" });
    expect(notices()).toEqual([expect.objectContaining({ kind: "task_move_notify", taskId: "sams", broughtIn: true, deadline: null })]);
  });

  it("makes a task with no Lead the changer's own, and Undo takes it all back", async () => {
    const changed = await setStatus("later", "In Progress").expect(200);
    expect(changed.body).toMatchObject({ place: SPRINT_1, status: "In Progress", assignedToUserId: ME });
    await request(app).put(`${MAF}/tasks/later?today=2027-01-05`).send({ place: "backlog", status: "Backlog", assignedToUserId: null }).expect(200);
    expect(stored("later")).toMatchObject({ place: "backlog", status: "Backlog" });
    expect(stored("later").assignedToUserId ?? null).toBeNull();
    expect(notices()).toHaveLength(1);
  });

  it("takes off the Lead a move gave, on the move's Undo", async () => {
    await move("later", { place: SPRINT_1 }).expect(200);
    expect(stored("later").assignedToUserId).toBe(ME);
    await move("later", { place: "backlog", undoStatus: "Backlog", undoLead: true }).expect(200);
    expect(stored("later")).toMatchObject({ place: "backlog", status: "Backlog" });
    expect(stored("later").assignedToUserId ?? null).toBeNull();
  });

  it("leaves a status change within the sprint alone", async () => {
    await setStatus("ccc", "To Do").expect(200);
    expect(stored("ccc")).toMatchObject({ place: SPRINT_1, status: "To Do", assignedToUserId: "sam" });
    expect(notices()).toEqual([]);
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Turning a Workspace Project's task into an epic, and back (EPICS.md, From a task). */
const app = createApp();
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const MAF = "/projects/maf/tasks";
const EPICS = "/workspaces/pmi/epics";
// A description longer than an epic's old limit, with line breaks.
const LONG = `The trust is formed and filed.\n\n${"Trustees, documents, fees and the form. ".repeat(150).trim()}`;

const task = (id: string, fields: Record<string, unknown> = {}) => ({
  pk: "PROJECT#maf",
  sk: `TASK#${id}`,
  type: "TASK",
  name: id,
  projectId: "maf",
  status: "To Do",
  completed: false,
  blockedByTaskIds: [],
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
  ...fields,
});

beforeEach(() => {
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI", sprintAnchor: "2026-12-28" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#boss", type: "MEMBER", role: "manager" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#sam", type: "MEMBER", role: "staff" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pmi" },
    task("first"),
    task("big", {
      name: "Epic | Form the trust",
      description: LONG,
      assignedToUserId: "sam",
      deadline: "2027-01-08",
      importance: 2,
      estimatedCost: 500,
      involvedUserIds: ["boss"],
      blockedByTaskIds: ["first"],
      subtasks: [
        { id: "s1", name: "Find trustees", status: "Done", completed: true, importance: null, deadline: null },
        { id: "s2", name: "Finalize documents", status: "In Progress", completed: false, importance: 3, deadline: null },
        { id: "s3", name: "File the form", status: "To Do", completed: false, importance: null, deadline: "2027-01-20" },
      ],
    }),
    task("after", { blockedByTaskIds: ["first", "big"] }),
    { pk: "PROJECT#maf", sk: "TASK_UPDATE#big#2026-12-20T00:00:00.000Z#a", type: "TASK_UPDATE", taskId: "big", kind: "comment", text: "Call the lawyer", actorUserId: "sam", createdAt: "2026-12-20T00:00:00.000Z" },
  ]);
});

const item = (sk: string) => allItems().find((each) => each.sk === sk);
const listed = async (userId = TEST_USER_ID) => (await request(app).get(`${MAF}?today=2027-01-05`).set(as(userId))).body as { id: string; name: string; epicId: string | null; waitsOnEpics: { name: string }[] }[];
const convert = (fields: Record<string, unknown> = {}, userId = TEST_USER_ID) =>
  request(app)
    .post(`${EPICS}/from-task?today=2027-01-05`)
    .set(as(userId))
    .send({ projectId: "maf", taskId: "big", name: "Form the trust", description: LONG, ownerUserId: "sam", ...fields });

describe("turning a task into an epic", () => {
  it("carries its name, whole description, Project and subtasks over, and hides the original everywhere", async () => {
    const made = await convert();
    expect(made.status).toBe(201);
    const epic = made.body;
    expect(epic).toMatchObject({ name: "Form the trust", description: LONG, ownerUserId: "sam", projectId: "maf", fromTaskId: "big", blockedByTaskIds: ["first"] });

    // Subtasks are the epic's tasks, in order, with their status, deadline and importance, and no Lead.
    const tasks = await listed();
    const inEpic = epic.taskIds.map((id: string) => tasks.find((each) => each.id === id));
    expect(inEpic).toMatchObject([
      { name: "Find trustees", status: "Done", completed: true, epicId: epic.id, assignedToUserId: null },
      { name: "Finalize documents", status: "In Progress", importance: 3, place: "sprint:2026-12-28" },
      { name: "File the form", status: "To Do", deadline: "2027-01-20", place: "sprint:2027-01-11" },
    ]);
    expect(inEpic[0].completedAt).toEqual(expect.any(String));

    // The original is kept, with what an epic can't hold, and listed nowhere.
    expect(item("TASK#big")).toMatchObject({ convertedToEpicId: epic.id, deadline: "2027-01-08", importance: 2, estimatedCost: 500, involvedUserIds: ["boss"] });
    expect(tasks.map((each) => each.id)).not.toContain("big");
    expect((await request(app).get("/tasks/mine")).body.map((each: { id: string }) => each.id)).not.toContain("big");
    await request(app).get(`${MAF}/big/updates`).expect(404);
    await request(app).put(`${MAF}/big`).send({ name: "Renamed" }).expect(404);
  });

  it("makes a task waiting on it wait on the epic, free once the epic closes", async () => {
    const { body: epic } = await convert();
    const after = () => listed().then((tasks) => tasks.find((each) => each.id === "after")!);
    expect(await after()).toMatchObject({ blockedByTaskIds: ["first"], waitsOnEpics: [{ id: epic.id, name: "Form the trust" }] });
    await request(app).patch(`${EPICS}/${epic.id}`).send({ status: "Closed" }).expect(200);
    expect((await after()).waitsOnEpics).toEqual([]);
  });

  it("works with no subtasks and no Lead", async () => {
    resetTable([...allItems().filter((each) => each.sk !== "TASK#big"), task("big", { name: "Insure the collection" })]);
    const { body: epic } = await convert({ name: "Insure the collection", description: null, ownerUserId: TEST_USER_ID });
    expect(epic).toMatchObject({ taskIds: [], description: null, ownerUserId: TEST_USER_ID, blockedByTaskIds: [] });
  });

  it("is for Owners and Managers, on an open task in no epic that no agent is working on", async () => {
    await convert({}, "sam").expect(403);
    const refused = async (fields: Record<string, unknown>) => {
      resetTable([...allItems().filter((each) => each.sk !== "TASK#big"), task("big", fields)]);
      return (await convert({}, "boss").expect(400)).body.message;
    };
    expect(await refused({ completed: true, status: "Done" })).toMatch(/finished task/);
    expect(await refused({ epicId: "other" })).toMatch(/already in a mini-project/);
    expect(await refused({ agentState: "claimed" })).toMatch(/agent is working/);
  });
});

describe("going back", () => {
  it("Undo puts everything back exactly as it was, subtasks included", async () => {
    const before = allItems();
    const { body: epic } = await convert();
    await request(app).post(`${EPICS}/${epic.id}/undo-from-task`).set(as("boss")).expect(200);
    expect(allItems().sort((a, b) => a.sk.localeCompare(b.sk))).toEqual(before.sort((a, b) => a.sk.localeCompare(b.sk)));
  });

  it("Make it a task again brings back the original, with the epic's changes and its comments; the epic's tasks stay", async () => {
    const { body: epic } = await convert();
    await request(app).patch(`${EPICS}/${epic.id}`).send({ name: "Form the MAF trust", description: "Filed", ownerUserId: "boss" }).expect(200);
    await request(app).post(`${EPICS}/${epic.id}/comments`).set(as("sam")).send({ text: "Trustees found" }).expect(201);
    const again = await request(app).post(`${EPICS}/${epic.id}/make-task`).set(as("boss"));
    expect(again.body).toMatchObject({ id: "big", name: "Form the MAF trust", description: "Filed", assignedToUserId: "boss", subtasks: [], deadline: "2027-01-08" });

    const tasks = await listed();
    expect(tasks.filter((each) => epic.taskIds.includes(each.id)).map((each) => each.epicId)).toEqual([null, null, null]);
    expect(tasks.find((each) => each.id === "after")).toMatchObject({ blockedByTaskIds: ["first", "big"], waitsOnEpics: [] });
    expect(item(`EPIC#${epic.id}`)).toBeUndefined();
    const comments = (await request(app).get(`${MAF}/big/updates`)).body.map((each: { text: string }) => each.text);
    expect(comments).toEqual(["Call the lawyer", "Trustees found"]);
  });

  it("deleting the epic deletes the original and its comments, and frees what waited on it", async () => {
    const { body: epic } = await convert();
    expect((await request(app).get(`${EPICS}/${epic.id}/comments`).set(as("sam"))).body.map((each: { text: string }) => each.text)).toEqual(["Call the lawyer"]);
    const deleted = await request(app).delete(`${EPICS}/${epic.id}`).set(as("boss"));
    expect(deleted.body).toEqual({ tasksLeft: 3, taskDeleted: true });
    expect(allItems().filter((each) => each.sk.includes("big"))).toEqual([]);
    expect((await listed()).find((each) => each.id === "after")).toMatchObject({ blockedByTaskIds: ["first"], waitsOnEpics: [] });
  });
});

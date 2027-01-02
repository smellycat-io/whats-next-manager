import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { changeEpicOrder } from "../lib/epics";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** A Workspace's epics and the tasks in them — see EPICS.md. */
const app = createApp();
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const ROLES = { boss: "manager", sam: "staff", pat: "partner", fin: "finance", reader: "viewer" } as const;

beforeEach(() => {
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    ...Object.entries(ROLES).map(([userId, role]) => ({ pk: "WORKSPACE#pmi", sk: `MEMBER#${userId}`, type: "MEMBER", role })),
    { pk: "WORKSPACE#pmi", sk: "MEMBER#limited", type: "MEMBER", role: "staff", projectIds: ["pen"] },
    { pk: "WORKSPACE#pmi", sk: "DESK#research", type: "DESK", name: "Research" },
    ...["maf", "pen"].flatMap((id) => [
      { pk: "WORKSPACE#pmi", sk: `PROJECT#${id}`, type: "WORKSPACE_PROJECT", name: id.toUpperCase() },
      { pk: `PROJECT#${id}`, sk: "METADATA", type: "PROJECT", name: id.toUpperCase(), workspaceId: "pmi" },
      { pk: `PROJECT#${id}`, sk: `TASK#${id}-1`, type: "TASK", name: `${id} one`, projectId: id, status: "To Do", completed: false, createdAt: "2026-12-01" },
      { pk: `PROJECT#${id}`, sk: `TASK#${id}-2`, type: "TASK", name: `${id} two`, projectId: id, status: "To Do", completed: false, createdAt: "2026-12-02" },
    ]),
    { pk: `USER#${TEST_USER_ID}`, sk: "TASK#mine", type: "TASK", name: "Personal", status: "To Do", completed: false },
  ]);
});

function newEpic(fields: Record<string, unknown> = {}, userId = TEST_USER_ID) {
  return request(app)
    .post("/workspaces/pmi/epics")
    .set(as(userId))
    .send({ name: "Form the MAF trust", description: "The trust is filed", ownerUserId: "sam", projectId: "maf", ...fields });
}
const epicItem = (id: string) => allItems().find((item) => item.sk === `EPIC#${id}`)!;
const taskItem = (sk: string) => allItems().find((item) => item.sk === `TASK#${sk}`)!;

describe("making epics", () => {
  it("is for Owners and Managers; everyone on the Workspace sees them", async () => {
    const made = await newEpic();
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ name: "Form the MAF trust", description: "The trust is filed", ownerUserId: "sam", projectId: "maf", deskId: null, status: "Open", taskIds: [], workspaceId: "pmi" });
    await newEpic({ name: "Launch the website", projectId: null, deskId: "research" }, "boss").expect(201);
    for (const userId of ["sam", "pat", "fin", "reader"]) await newEpic({}, userId).expect(403);
    const listed = await request(app).get("/workspaces/pmi/epics").set(as("reader"));
    expect(listed.body.epics.map((epic: { name: string }) => epic.name).sort()).toEqual(["Form the MAF trust", "Launch the website"]);
    await request(app).get("/workspaces/pmi/epics").set(as("stranger")).expect(404);
  });

  it("needs an owner on the Workspace, one of its Projects, and one of its desks", async () => {
    await newEpic({ ownerUserId: "stranger" }).expect(400);
    await newEpic({ projectId: "elsewhere" }).expect(400);
    await newEpic({ deskId: "nope" }).expect(400);
    await newEpic({ name: "  " }).expect(400);
  });

  it("can't lose its owner", async () => {
    const { body: epic } = await newEpic();
    await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).send({ ownerUserId: null }).expect(400);
    expect(epicItem(epic.id).ownerUserId).toBe("sam");
  });

  it("hides an epic in a Project someone can't reach", async () => {
    const { body: epic } = await newEpic();
    expect((await request(app).get("/workspaces/pmi/epics").set(as("limited"))).body.epics).toEqual([]);
    await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).set(as("limited")).send({ name: "x" }).expect(403);
  });
});

describe("a task's epic", () => {
  it("is set by anyone who can edit the task, goes to the bottom of the epic's order, and is logged with an Undo", async () => {
    const { body: epic } = await newEpic();
    await request(app).put(`/workspaces/pmi/epics/${epic.id}/order`).set(as("boss")).send({ taskIds: ["maf-2"] }).expect(200);
    const put = await request(app).put("/projects/maf/tasks/maf-1").set(as("sam")).send({ epicId: epic.id });
    expect(put.body.epicId).toBe(epic.id);
    expect(epicItem(epic.id).taskIds).toEqual(["maf-2", "maf-1"]);
    await request(app).put("/projects/maf/tasks/maf-2").set(as("fin")).send({ epicId: null }).expect(403);

    const log = (await request(app).get("/projects/maf/tasks/maf-1/updates").set(as("reader"))).body;
    expect(log).toEqual([expect.objectContaining({ kind: "change", text: "Put in mini-project Form the MAF trust", actorUserId: "sam", change: { field: "epicId", before: null, after: epic.id, undone: false } })]);

    const undone = await request(app).post(`/projects/maf/tasks/maf-1/updates/${encodeURIComponent(log[0].id)}/undo`).set(as("pat"));
    expect(undone.body.change.undone).toBe(true);
    expect(taskItem("maf-1").epicId).toBeUndefined();
    expect(epicItem(epic.id).taskIds).toEqual(["maf-2"]);
    // Undo adds nothing to the log, and works once.
    expect((await request(app).get("/projects/maf/tasks/maf-1/updates")).body).toHaveLength(1);
    await request(app).post(`/projects/maf/tasks/maf-1/updates/${encodeURIComponent(log[0].id)}/undo`).expect(409);
    await request(app).post(`/projects/maf/tasks/maf-1/updates/${encodeURIComponent(log[0].id)}/undo`).set(as("reader")).expect(403);
  });

  it("can't be undone once someone has changed it since", async () => {
    const { body: first } = await newEpic();
    const { body: second } = await newEpic({ name: "Insure the collection" });
    await request(app).put("/projects/maf/tasks/maf-1").send({ epicId: first.id }).expect(200);
    await request(app).put("/projects/maf/tasks/maf-1").send({ epicId: second.id }).expect(200);
    const log = (await request(app).get("/projects/maf/tasks/maf-1/updates")).body;
    expect(log.map((entry: { text: string }) => entry.text)).toEqual(["Put in mini-project Form the MAF trust", "Moved from mini-project Form the MAF trust to mini-project Insure the collection"]);
    await request(app).post(`/projects/maf/tasks/maf-1/updates/${encodeURIComponent(log[0].id)}/undo`).expect(409);
  });

  it("must be an open epic of the task's Workspace, in its Project or in none", async () => {
    const { body: maf } = await newEpic();
    const { body: anywhere } = await newEpic({ name: "Website", projectId: null });
    await request(app).put("/projects/pen/tasks/pen-1").send({ epicId: maf.id }).expect(400);
    await request(app).put("/projects/pen/tasks/pen-1").send({ epicId: anywhere.id }).expect(200);
    await request(app).put("/tasks/mine").send({ epicId: anywhere.id }).expect(400);
    await request(app).patch(`/workspaces/pmi/epics/${maf.id}`).send({ status: "Closed" }).expect(200);
    await request(app).put("/projects/maf/tasks/maf-1").send({ epicId: maf.id }).expect(400);
  });

  it("is set on a task made from the epic's page, at the bottom of its order", async () => {
    const { body: epic } = await newEpic();
    await request(app).put("/projects/maf/tasks/maf-1").send({ epicId: epic.id }).expect(200);
    const made = await request(app).post("/projects/maf/tasks").set(as("sam")).send({ name: "File the form", epicId: epic.id });
    expect(made.body.epicId).toBe(epic.id);
    expect(epicItem(epic.id).taskIds).toEqual(["maf-1", made.body.id]);
  });
});

describe("changing, ordering, closing and deleting epics", () => {
  it("keeps a shared order of a place's epics, set by Owners and Managers", async () => {
    await request(app).put("/workspaces/pmi/epics/orders/project:maf").set(as("boss")).send({ epicIds: ["b", "a", "b"] }).expect(200);
    await request(app).put("/workspaces/pmi/epics/orders/project:maf").set(as("sam")).send({ epicIds: ["a"] }).expect(403);
    await request(app).put("/workspaces/pmi/epics/orders/elsewhere").send({ epicIds: [] }).expect(400);
    expect((await request(app).get("/workspaces/pmi/epics").set(as("reader"))).body.orders).toEqual({ "project:maf": ["b", "a"] });
  });

  it("closes and reopens, noting when it closed", async () => {
    const { body: epic } = await newEpic();
    const closed = await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).set(as("boss")).send({ status: "Closed" });
    expect(closed.body).toMatchObject({ status: "Closed", closedAt: expect.any(String) });
    await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).set(as("sam")).send({ status: "Open" }).expect(403);
    expect((await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).send({ status: "Open" })).body).toMatchObject({ status: "Open", closedAt: null });
  });

  it("won't move to a Project while it holds another Project's tasks", async () => {
    const { body: epic } = await newEpic({ projectId: null });
    await request(app).put("/projects/pen/tasks/pen-1").send({ epicId: epic.id }).expect(200);
    await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).send({ projectId: "maf" }).expect(400);
    expect((await request(app).patch(`/workspaces/pmi/epics/${epic.id}`).send({ projectId: "pen", description: null })).body).toMatchObject({ projectId: "pen", description: null });
  });

  it("keeps tasks put in it since someone's copy was loaded when they reorder", async () => {
    const { body: epic } = await newEpic();
    for (const id of ["maf-1", "maf-2"]) await request(app).put(`/projects/maf/tasks/${id}`).send({ epicId: epic.id }).expect(200);
    // Their copy only knew maf-2; maf-1 keeps its place after it.
    const reordered = await request(app).put(`/workspaces/pmi/epics/${epic.id}/order`).set(as("boss")).send({ taskIds: ["maf-2"] });
    expect(reordered.body.taskIds).toEqual(["maf-2", "maf-1"]);
  });

  it("tries again when someone else changed the epic between reading and writing it", async () => {
    const { body: epic } = await newEpic();
    let reads = 0;
    const saved = await changeEpicOrder("pmi", epic.id, (taskIds) => {
      // The first time, another change lands in between and adds maf-2.
      if ((reads += 1) === 1) Object.assign(epicItem(epic.id), { taskIds: ["maf-2"], updatedAt: "someone else" });
      return [...taskIds, "maf-1"];
    });
    expect(reads).toBe(2);
    expect(saved?.taskIds).toEqual(["maf-2", "maf-1"]);
  });

  it("goes with its Project when the Project is deleted", async () => {
    const { body: epic } = await newEpic();
    const { body: across } = await newEpic({ name: "Launch the website", projectId: null });
    await request(app).put(`/workspaces/pmi/epics/orders/project:maf`).send({ epicIds: [epic.id] }).expect(200);
    await request(app).delete("/projects/maf").expect(204);
    expect(allItems().filter((item) => item.type === "EPIC" || item.type === "EPIC_ORDER").map((item) => item.sk)).toEqual([`EPIC#${across.id}`]);
  });

  it("deletes without deleting its tasks, which stay in their Project in no epic", async () => {
    const { body: epic } = await newEpic();
    await request(app).put("/projects/maf/tasks/maf-1").send({ epicId: epic.id }).expect(200);
    await request(app).put("/projects/maf/tasks/maf-2").send({ epicId: epic.id }).expect(200);
    await request(app).delete(`/workspaces/pmi/epics/${epic.id}`).set(as("sam")).expect(403);
    expect((await request(app).delete(`/workspaces/pmi/epics/${epic.id}`).set(as("boss"))).body).toEqual({ tasksLeft: 2, taskDeleted: false });
    expect(allItems().some((item) => item.type === "EPIC")).toBe(false);
    expect([taskItem("maf-1"), taskItem("maf-2")].map((task) => [task.name, task.epicId])).toEqual([
      ["maf one", undefined],
      ["maf two", undefined],
    ]);
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem } from "../db/client";
import { TEST_ACTOR_HEADER, TEST_USER_ID } from "../test-support/fake-auth";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../db/client")>()),
  getItem: vi.fn(),
  putItem: vi.fn(),
  queryByPk: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
}));

const app = createApp();
const userPk = `USER#${TEST_USER_ID}`;
const task = (id: string, fields: Record<string, unknown> = {}): TableItem => ({
  pk: userPk,
  sk: `TASK#${id}`,
  name: id,
  ...fields,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(updateItem).mockImplementation(async (pk, sk, updates) => ({ pk, sk, ...updates }));
});

describe("POST /tasks", () => {
  it("puts a task with no Area or project in Unsorted, stamped with its creator", async () => {
    const response = await request(app).post("/tasks").send({ name: "Call the vet", source: "phone" });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ status: "Unsorted", source: "phone", createdBy: TEST_USER_ID });
    expect(response.body.createdAt).toBe(response.body.updatedAt);
  });

  it("defaults a task with a project to Backlog", async () => {
    vi.mocked(getItem).mockResolvedValue(undefined);
    const response = await request(app).post("/tasks").send({ name: "Draft brief", projectId: "p1" });
    expect(response.body.status).toBe("Backlog");
  });

  it("marks tasks created by an agent as agent-sourced, whatever source it claims", async () => {
    const response = await request(app)
      .post("/tasks")
      .set(TEST_ACTOR_HEADER, "agent")
      .send({ name: "Follow up", source: "phone" });
    expect(response.body).toMatchObject({ source: "agent", createdBy: "agent" });
  });

  it("rejects an unknown status", async () => {
    const response = await request(app).post("/tasks").send({ name: "x", status: "Inbox" });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("status must be one of: Unsorted, Backlog, To Do, In Progress, Done");
  });

  it("refuses to create a task already claimed", async () => {
    const response = await request(app).post("/tasks").send({ name: "x", agentState: "claimed" });
    expect(response.status).toBe(400);
    expect(putItem).not.toHaveBeenCalled();
  });
});

describe("task details", () => {
  it("stores importance, a deadline and subtasks, filling in each subtask's id and status", async () => {
    vi.mocked(getItem).mockResolvedValue(undefined);
    const response = await request(app)
      .post("/tasks")
      .send({
        name: "Plan the launch",
        projectId: "p1",
        importance: 8,
        deadline: "2026-12-15",
        subtasks: [{ name: " Book venue ", importance: 10 }, { name: "Send invites", status: "Done", deadline: "2026-12-10" }],
      });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ importance: 8, deadline: "2026-12-15" });
    const [venue, invites] = response.body.subtasks;
    expect(venue).toMatchObject({ name: "Book venue", status: "To Do", completed: false, importance: 10, deadline: null });
    expect(venue.id).toEqual(expect.any(String));
    expect(invites).toMatchObject({ status: "Done", completed: true, importance: null, deadline: "2026-12-10" });
  });

  it("keeps a subtask's id and makes completed follow its status on update", async () => {
    const response = await request(app)
      .put("/tasks/t1")
      .send({ subtasks: [{ id: "s1", name: "Book venue", status: "In Progress", completed: true }] });
    expect(response.body.subtasks).toEqual([
      { id: "s1", name: "Book venue", status: "In Progress", completed: false, importance: null, deadline: null },
    ]);
  });

  it("stamps when a task is finished, keeps it while it stays done, and clears it as it reopens", async () => {
    vi.mocked(getItem).mockResolvedValue(task("t1", { completed: false }));
    await request(app).put("/tasks/t1").send({ status: "Done", completed: true });
    const finished = vi.mocked(updateItem).mock.calls[0][2];
    expect(finished.completedAt).toBe(finished.updatedAt);

    vi.mocked(getItem).mockResolvedValue(task("t1", { completed: true, completedAt: "2026-12-01T00:00:00Z" }));
    await request(app).put("/tasks/t1").send({ status: "Done", completed: true });
    expect(vi.mocked(updateItem).mock.calls[1][2]).not.toHaveProperty("completedAt");

    await request(app).put("/tasks/t1").send({ status: "To Do", completed: false });
    expect(vi.mocked(updateItem).mock.calls[2][2]).toMatchObject({ completedAt: null });
  });

  it("renames a task and clears its description with null", async () => {
    await request(app).put("/tasks/t1").send({ name: "Call Sam", description: null });
    expect(vi.mocked(updateItem).mock.calls[0][2]).toMatchObject({ name: "Call Sam", description: null });
  });

  it("clears importance and the deadline with null", async () => {
    await request(app).put("/tasks/t1").send({ importance: null, deadline: null });
    expect(vi.mocked(updateItem).mock.calls[0][2]).toMatchObject({ importance: null, deadline: null });
  });

  it.each([
    [{ name: "  " }, "name can't be blank"],
    [{ description: 5 }, "description must be text"],
    [{ importance: 11 }, "importance must be a whole number from 1 to 10"],
    [{ importance: 2.5 }, "importance must be a whole number from 1 to 10"],
    [{ deadline: "next week" }, "deadline must be a date in YYYY-MM-DD form"],
    [{ subtasks: [{ name: "" }] }, "subtasks[0].name is required"],
    [{ subtasks: [{ name: "a", status: "Unsorted" }] }, "subtasks[0].status must be one of: Backlog, To Do, In Progress, Done"],
    [{ subtasks: [{ name: "a", importance: 0 }] }, "subtasks[0].importance must be a whole number from 1 to 10"],
  ])("rejects %j", async (fields, message) => {
    const response = await request(app).put("/tasks/t1").send(fields);
    expect(response.status).toBe(400);
    expect(response.body.message).toBe(message);
  });

  it("reads subtasks saved before they had a status from their checkbox", async () => {
    vi.mocked(queryByPk).mockResolvedValue([
      task("t1", { subtasks: [{ id: "s1", name: "a", completed: true }, { id: "s2", name: "b", completed: false }] }),
    ]);
    const response = await request(app).get("/tasks");
    expect(response.body[0].subtasks.map((subtask: { status: string }) => subtask.status)).toEqual(["Done", "To Do"]);
  });
});

describe("GET /tasks", () => {
  it("filters by agentState and updatedSince", async () => {
    vi.mocked(queryByPk).mockResolvedValue([
      task("old", { agentState: "queued", updatedAt: "2026-11-01T00:00:00.000Z" }),
      task("new", { agentState: "queued", updatedAt: "2026-11-20T00:00:00.000Z" }),
      task("running", { agentState: "running", updatedAt: "2026-11-21T00:00:00.000Z" }),
    ]);
    const response = await request(app).get("/tasks?agentState=queued&updatedSince=2026-11-10T00:00:00.000Z");
    expect(response.body.map((t: { id: string }) => t.id)).toEqual(["new"]);
  });
});

describe("start dates and blockers", () => {
  it("stores a start date and the blocking tasks, without repeats", async () => {
    vi.mocked(getItem).mockResolvedValue(undefined);
    vi.mocked(queryByPk).mockResolvedValue([task("b1"), task("b2")]);
    const response = await request(app)
      .post("/tasks")
      .send({ name: "Paint", startDate: "2026-12-20", blockedByTaskIds: ["b1", "b2", "b1"] });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ startDate: "2026-12-20", blockedByTaskIds: ["b1", "b2"] });
  });

  it.each([
    [{ startDate: "next week" }, "startDate must be a date in YYYY-MM-DD form"],
    [{ blockedByTaskIds: "b1" }, "blockedByTaskIds must be a list of task ids"],
    [{ blockedByTaskIds: ["nope"] }, "blockedByTaskIds has no task nope"],
  ])("rejects %j", async (fields, message) => {
    vi.mocked(queryByPk).mockResolvedValue([task("b1")]);
    const response = await request(app).post("/tasks").send({ name: "x", ...fields });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe(message);
  });

  it("won't let a task block itself", async () => {
    const response = await request(app).put("/tasks/t1").send({ blockedByTaskIds: ["t1"] });
    expect(response.body.message).toBe("A task can't be blocked by itself");
  });

  it("won't let tasks wait on each other, even through another task", async () => {
    // b1 waits on b2, which waits on t1: t1 can't then wait on b1.
    vi.mocked(queryByPk).mockResolvedValue([
      task("t1"),
      task("b1", { blockedByTaskIds: ["b2"] }),
      task("b2", { blockedByTaskIds: ["t1"] }),
    ]);
    const response = await request(app).put("/tasks/t1").send({ blockedByTaskIds: ["b1"] });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("That blocker already waits on this task, so neither could start");
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("clears blockers and the start date", async () => {
    await request(app).put("/tasks/t1").send({ blockedByTaskIds: [], startDate: null });
    expect(vi.mocked(updateItem).mock.calls[0][2]).toMatchObject({ blockedByTaskIds: [], startDate: null });
  });
});

describe("PUT /tasks/:id", () => {
  it("releases the claim when a task is requeued", async () => {
    await request(app).put("/tasks/t1").send({ agentState: "queued" });
    expect(vi.mocked(updateItem).mock.calls[0][2]).toMatchObject({
      agentState: "queued",
      agentClaimedBy: null,
      agentClaimedAt: null,
      agentHeartbeatAt: null,
    });
  });

  it("stamps updatedAt on every update", async () => {
    await request(app).put("/tasks/t1").send({ name: "Renamed" });
    expect(vi.mocked(updateItem).mock.calls[0][2].updatedAt).toEqual(expect.any(String));
  });
});

describe("POST /tasks/:id/claim", () => {
  it("claims a queued task for the worker", async () => {
    vi.mocked(getItem).mockResolvedValue(task("t1", { agentState: "queued" }));
    const response = await request(app).post("/tasks/t1/claim").send({ workerId: "mac" });
    expect(response.status).toBe(200);
    expect(vi.mocked(updateItem).mock.calls[0][3]).toEqual({ agentState: "queued" });
    expect(response.body).toMatchObject({ agentState: "claimed", agentClaimedBy: "mac" });
  });

  it("returns 409 when the task is no longer queued", async () => {
    vi.mocked(updateItem).mockResolvedValue(undefined);
    vi.mocked(getItem).mockResolvedValue(task("t1", { agentState: "claimed" }));
    const response = await request(app).post("/tasks/t1/claim").send({ workerId: "mac" });
    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Task is not queued");
  });

  it("returns 404 when the task doesn't exist", async () => {
    vi.mocked(getItem).mockResolvedValue(undefined);
    const response = await request(app).post("/tasks/missing/claim").send({ workerId: "mac" });
    expect(response.status).toBe(404);
  });

  it("won't claim a task before its start date", async () => {
    vi.mocked(getItem).mockResolvedValue(task("t1", { agentState: "queued", startDate: "2999-01-01" }));
    const response = await request(app).post("/tasks/t1/claim").send({ workerId: "mac" });
    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Task can't start until 2999-01-01");
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("won't claim a task until its blockers are done, ignoring deleted ones", async () => {
    const items: Record<string, TableItem | undefined> = {
      "TASK#t1": task("t1", { agentState: "queued", startDate: "2000-01-01", blockedByTaskIds: ["gone", "b1"] }),
      "TASK#b1": task("Book the venue", { completed: false }),
    };
    vi.mocked(getItem).mockImplementation(async (_pk, sk) => items[sk]);
    const blocked = await request(app).post("/tasks/t1/claim").send({ workerId: "mac" });
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toBe('Task is waiting on "Book the venue"');

    items["TASK#b1"] = task("Book the venue", { completed: true });
    const claimed = await request(app).post("/tasks/t1/claim").send({ workerId: "mac" });
    expect(claimed.status).toBe(200);
  });

  it("requires a workerId", async () => {
    const response = await request(app).post("/tasks/t1/claim").send({});
    expect(response.status).toBe(400);
  });
});

describe("POST /tasks/:id/heartbeat", () => {
  it("only extends a claim held by the same worker", async () => {
    vi.mocked(updateItem).mockResolvedValue(undefined);
    vi.mocked(getItem).mockResolvedValue(task("t1", { agentClaimedBy: "pi" }));
    const response = await request(app).post("/tasks/t1/heartbeat").send({ workerId: "mac" });
    expect(vi.mocked(updateItem).mock.calls[0][3]).toEqual({ agentClaimedBy: "mac" });
    expect(response.status).toBe(409);
  });
});

describe("task updates", () => {
  it("records the actor and bumps the task's updatedAt", async () => {
    vi.mocked(getItem).mockResolvedValue(task("t1"));
    const response = await request(app)
      .post("/tasks/t1/updates")
      .set(TEST_ACTOR_HEADER, "agent")
      .send({ kind: "progress", text: "Drafted the outline" });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ taskId: "t1", kind: "progress", actorUserId: "agent" });
    expect(vi.mocked(putItem).mock.calls[0][0].sk).toMatch(/^TASK_UPDATE#t1#\d{4}-/);
    expect(updateItem).toHaveBeenCalledWith(userPk, "TASK#t1", { updatedAt: expect.any(String) });
  });

  it("returns 404 for a task that doesn't exist", async () => {
    vi.mocked(getItem).mockResolvedValue(undefined);
    const response = await request(app).post("/tasks/missing/updates").send({ kind: "progress", text: "x" });
    expect(response.status).toBe(404);
    expect(putItem).not.toHaveBeenCalled();
  });

  it("lists one task's updates by their shared prefix", async () => {
    vi.mocked(queryByPk).mockResolvedValue([]);
    await request(app).get("/tasks/t1/updates");
    expect(queryByPk).toHaveBeenCalledWith(userPk, "TASK_UPDATE#t1#");
  });
});

describe("DELETE /tasks/:id", () => {
  it("deletes the task's progress log with it", async () => {
    vi.mocked(deleteItem).mockResolvedValue(true);
    vi.mocked(queryByPk).mockResolvedValue([
      { pk: userPk, sk: "TASK_UPDATE#t1#2026-11-01T00:00:00.000Z#a" },
      { pk: userPk, sk: "TASK_UPDATE#t1#2026-11-02T00:00:00.000Z#b" },
    ]);
    const response = await request(app).delete("/tasks/t1");
    expect(response.status).toBe(204);
    expect(queryByPk).toHaveBeenCalledWith(userPk, "TASK_UPDATE#t1#");
    expect(vi.mocked(deleteItem).mock.calls.map((call) => call[1])).toEqual([
      "TASK#t1",
      "TASK_UPDATE#t1#2026-11-01T00:00:00.000Z#a",
      "TASK_UPDATE#t1#2026-11-02T00:00:00.000Z#b",
    ]);
  });

  it("returns 404 without touching updates when the task doesn't exist", async () => {
    vi.mocked(deleteItem).mockResolvedValue(false);
    const response = await request(app).delete("/tasks/missing");
    expect(response.status).toBe(404);
    expect(queryByPk).not.toHaveBeenCalled();
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { pushToPerson } from "../notify/push";
import { notifyTaskComment } from "../notify/task-comments";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, putItem, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../notify/push", async (original) => ({ ...(await original<typeof import("../notify/push")>()), pushToPerson: vi.fn(async () => undefined) }));

/** Comments on tasks (COLLABORATION.md, Task comments). */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const shared = "/projects/maf/tasks/brief";

beforeEach(() => {
  vi.mocked(pushToPerson).mockClear();
  resetTable([
    { pk: `USER#${ME}`, sk: "TASK#walk", type: "TASK", name: "Walk daily", status: "Backlog" },
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "member", email: "sam@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#reader", type: "MEMBER", role: "viewer", email: "reader@example.com" },
    { pk: "WORKSPACE#pin", sk: "PROJECT#maf", type: "PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pin" },
    { pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", assignedToUserId: "sam" },
  ]);
});

describe("task comments", () => {
  it("are part of the task's log, on a person's own task", async () => {
    const posted = await request(app).post("/tasks/walk/comments").send({ text: "  Try mornings  " });
    expect(posted.status).toBe(201);
    expect(posted.body).toMatchObject({ kind: "comment", text: "Try mornings", actorUserId: ME, taskId: "walk", mentions: [] });
    const log = (await request(app).get("/tasks/walk/updates")).body;
    expect(log).toEqual([expect.objectContaining({ id: posted.body.id, kind: "comment", text: "Try mornings" })]);
  });

  it("need some text, and not too much", async () => {
    expect((await request(app).post("/tasks/walk/comments").send({ text: "   " })).status).toBe(400);
    expect((await request(app).post("/tasks/walk/comments").send({ text: "x".repeat(4001) })).status).toBe(400);
    expect((await request(app).post("/tasks/nope/comments").send({ text: "Hi" })).status).toBe(404);
  });

  it("are open to anyone who can see a shared task, view-only too, and know who they @mention", async () => {
    const posted = await request(app).post(`${shared}/comments`).set(as("reader")).send({ text: "@sam is this the March deck?" });
    expect(posted.status).toBe(201);
    expect(posted.body.mentions).toEqual(["sam"]);
    // Viewing isn't changing: the reader still can't edit the task itself.
    expect((await request(app).put(shared).set(as("reader")).send({ name: "x" })).status).toBe(403);
    expect((await request(app).post(`${shared}/comments`).set(as("stranger")).send({ text: "Hi" })).status).toBe(404);
  });

  it("are edited and deleted only by whoever wrote them", async () => {
    const { id } = (await request(app).post(`${shared}/comments`).set(as("sam")).send({ text: "Sending Friday" })).body;
    const path = `${shared}/comments/${encodeURIComponent(id)}`;
    expect((await request(app).put(path).send({ text: "Mine now" })).status).toBe(403);
    expect((await request(app).delete(path)).status).toBe(403);

    const edited = await request(app).put(path).set(as("sam")).send({ text: "Sending Monday, @me" });
    expect(edited.body).toMatchObject({ text: "Sending Monday, @me", mentions: [ME], editedAt: expect.any(String) });
    await request(app).delete(path).set(as("sam")).expect(204);
    expect(allItems().some((item) => item.kind === "comment")).toBe(false);
    expect((await request(app).delete(path).set(as("sam"))).status).toBe(404);
  });

  it("aren't something else in the log: progress can't be edited as a comment", async () => {
    putItem({ pk: "PROJECT#maf", sk: "TASK_UPDATE#brief#2026-12-29T00:00:00Z#a1", type: "TASK_UPDATE", taskId: "brief", kind: "progress", text: "Drafted", actorUserId: ME });
    expect((await request(app).put(`${shared}/comments/${encodeURIComponent("brief#2026-12-29T00:00:00Z#a1")}`).send({ text: "x" })).status).toBe(404);
  });

  it("notify the people they @mention and the assignee, never their writer", async () => {
    const { id } = (await request(app).post(`${shared}/comments`).set(as("reader")).send({ text: "@me can you check?" })).body;
    await notifyTaskComment("PROJECT#maf", `TASK_UPDATE#${id}`);
    const told = vi.mocked(pushToPerson).mock.calls.map(([userId]) => userId).sort();
    expect(told).toEqual([ME, "sam"].sort());
    expect(vi.mocked(pushToPerson).mock.calls[0][1]).toMatchObject({ title: "reader on Send the brief", body: "@me can you check?", url: "/#project/maf" });

    // The assignee writing tells only who they mention.
    vi.mocked(pushToPerson).mockClear();
    const own = (await request(app).post(`${shared}/comments`).set(as("sam")).send({ text: "Done soon" })).body;
    await notifyTaskComment("PROJECT#maf", `TASK_UPDATE#${own.id}`);
    expect(pushToPerson).not.toHaveBeenCalled();
  });
});

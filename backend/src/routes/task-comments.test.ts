import type Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { askClaude } from "../manager/claude";
import { answerTaskComment } from "../manager/task-comment-answers";
import { pushToPerson } from "../notify/push";
import { notifyTaskComment } from "../notify/task-comments";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, putItem, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../notify/push", async (original) => ({ ...(await original<typeof import("../notify/push")>()), pushToPerson: vi.fn(async () => undefined) }));

/** Comments on tasks (COLLABORATION.md, Task comments). */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const shared = "/projects/maf/tasks/brief";

const claude = vi.mocked(askClaude);
const answer = (content: unknown[], stop_reason: Anthropic.StopReason = "end_turn") =>
  ({ id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }) as unknown as Anthropic.Message;
const says = (text: string) => answer([{ type: "text", text, citations: null }]);
const calls = (name: string, input: Record<string, unknown>) => answer([{ type: "tool_use", id: `call-${name}`, name, input }], "tool_use");
const managerComments = () => allItems().filter((item) => item.kind === "comment" && item.actorUserId === "manager");
/** The manager's answer as the app reads it; it can share a millisecond with the question, so it's found by who wrote it. */
const managerReply = async () => (await request(app).get(`${shared}/updates`)).body.find((update: { actorUserId: string }) => update.actorUserId === "manager");

beforeEach(() => {
  vi.mocked(pushToPerson).mockClear();
  claude.mockReset();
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

  describe("@manager", () => {
    it("answers in the thread, reading the task, and tells who asked", async () => {
      await request(app).post(`${shared}/comments`).set(as("sam")).send({ text: "Draft is in Documents" });
      claude.mockResolvedValueOnce(calls("read_task", { task_id: "brief" })).mockResolvedValueOnce(says("Sam says the draft is in Documents; it's due when you set a deadline."));
      const { id } = (await request(app).post(`${shared}/comments`).set(as("reader")).send({ text: "@manager where's the draft?" })).body;
      await answerTaskComment("PROJECT#maf", `TASK_UPDATE#${id}`);

      const prompt = JSON.stringify(claude.mock.calls[0][0].messages[0].content);
      expect(prompt).toContain("Draft is in Documents");
      expect(prompt).toContain("@manager where's the draft?");
      // read_task gave the model the comments too.
      expect(JSON.stringify(claude.mock.calls[1][0].messages.at(-1))).toContain("Draft is in Documents");
      expect(managerComments()).toEqual([expect.objectContaining({ text: expect.stringContaining("draft is in Documents"), mentions: ["reader"] })]);
      expect(vi.mocked(pushToPerson).mock.calls.map(([userId]) => userId)).toContain("reader");
      expect(await managerReply()).toMatchObject({ kind: "comment", text: expect.any(String) });
    });

    it("suggests changes that wait for the asker's Do it on its comment, with Undo after", async () => {
      claude.mockResolvedValueOnce(calls("update_task", { task_id: "brief", deadline: "2027-01-10" })).mockResolvedValueOnce(says("I'd move it to January 10."));
      const { id } = (await request(app).post(`${shared}/comments`).send({ text: "@manager push this to Jan 10" })).body;
      await answerTaskComment("PROJECT#maf", `TASK_UPDATE#${id}`);
      const reply = await managerReply();
      expect(reply.report).toEqual({ askedBy: ME, actions: [expect.objectContaining({ kind: "task_update", status: "proposed", approvable: true, fields: expect.objectContaining({ name: "Send the brief", changes: "due 2027-01-10" }) })] });
      expect(reply.report.actions[0]).not.toHaveProperty("tool");
      expect(allItems().find((item) => item.sk === "TASK#brief")).not.toHaveProperty("deadline");

      const path = `${shared}/comments/${encodeURIComponent(reply.id)}`;
      expect((await request(app).post(`${path}/approve`).set(as("sam")).send({ index: 0 })).status).toBe(403);
      const done = await request(app).post(`${path}/approve`).send({ index: 0 });
      expect(done.body.report.actions[0]).toMatchObject({ status: "done", undoable: true });
      expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ deadline: "2027-01-10" });

      const undone = await request(app).post(`${path}/undo`).send({ index: 0 });
      expect(undone.body.report.actions[0]).toMatchObject({ status: "undone" });
      expect(allItems().find((item) => item.sk === "TASK#brief")).not.toHaveProperty("deadline");
    });

    it("changes a status by a planned sprint's rule, and its Undo puts back the place and Lead", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2027, 0, 5, 12));
      putItem({ pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN", sprintAnchor: "2026-12-28" });
      putItem({ pk: "PROJECT#maf", sk: "SPRINT#2026-12-28", type: "SPRINT", planned: true });
      putItem({ pk: "PROJECT#maf", sk: "TASK#loose", type: "TASK", name: "Loose end", status: "Backlog", place: "backlog", projectId: "maf" });
      const loose = "/projects/maf/tasks/loose";
      claude.mockResolvedValueOnce(calls("update_task", { task_id: "loose", status: "In Progress" })).mockResolvedValueOnce(says("I'd start it."));
      const { id } = (await request(app).post(`${loose}/comments`).send({ text: "@manager start this" })).body;
      await answerTaskComment("PROJECT#maf", `TASK_UPDATE#${id}`);
      const reply = (await request(app).get(`${loose}/updates`)).body.find((update: { actorUserId: string }) => update.actorUserId === "manager");
      const path = `${loose}/comments/${encodeURIComponent(reply.id)}`;
      await request(app).post(`${path}/approve`).send({ index: 0 }).expect(200);
      const task = () => allItems().find((item) => item.sk === "TASK#loose")!;
      expect(task()).toMatchObject({ place: "sprint:2026-12-28", status: "In Progress", assignedToUserId: ME });
      await request(app).post(`${path}/undo`).send({ index: 0 }).expect(200);
      expect(task()).toMatchObject({ place: "backlog", status: "Backlog" });
      expect(task().assignedToUserId ?? null).toBeNull();
      vi.useRealTimers();
    });

    it("can be told no", async () => {
      claude.mockResolvedValueOnce(calls("update_task", { task_id: "brief", status: "Done" })).mockResolvedValueOnce(says("I'd mark it done."));
      const { id } = (await request(app).post(`${shared}/comments`).send({ text: "@manager is this finished?" })).body;
      await answerTaskComment("PROJECT#maf", `TASK_UPDATE#${id}`);
      const reply = await managerReply();
      const skipped = await request(app).post(`${shared}/comments/${encodeURIComponent(reply.id)}/decline`).send({ all: true });
      expect(skipped.body.report.actions[0]).toMatchObject({ status: "declined" });
      expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ status: "To Do" });
    });

    it("never answers itself", async () => {
      putItem({ pk: "PROJECT#maf", sk: "TASK_UPDATE#brief#2026-12-29T00:00:00Z#m1", type: "TASK_UPDATE", taskId: "brief", kind: "comment", text: "@manager hi", actorUserId: "manager" });
      await answerTaskComment("PROJECT#maf", "TASK_UPDATE#brief#2026-12-29T00:00:00Z#m1");
      expect(claude).not.toHaveBeenCalled();
    });
  });
});

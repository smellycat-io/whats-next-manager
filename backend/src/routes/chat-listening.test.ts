import type Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { AI_JOINED, AI_LEFT, LULL_MS } from "../lib/chat-listening";
import { askClaude } from "../manager/claude";
import { CHAT_PASSES_PER_DAY, UNDO_MS, listen, sweepQuietChannels } from "../manager/listener";
import { invokeReplyFunction } from "../manager/reply-function";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, putItem, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: vi.fn(async () => undefined), askForImportanceGuess: vi.fn(async () => undefined) }));

/** The manager listening in #general (CHAT.md, The manager in the main channel). */
const app = createApp();
const claude = vi.mocked(askClaude);
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const general = "/workspaces/pin/channels/general";
const later = () => new Date(Date.now() + LULL_MS + 1000);

function answer(content: Anthropic.ContentBlock[], stop_reason: Anthropic.StopReason = "end_turn"): Anthropic.Message {
  return { id: "msg", type: "message", role: "assistant", model: "claude-haiku-5-5", content, stop_reason, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 } } as unknown as Anthropic.Message;
}
const says = (text: string) => answer([{ type: "text", text, citations: null } as Anthropic.TextBlock]);
const calls = (name: string, input: Record<string, unknown>) => answer([{ type: "tool_use", id: `call-${name}`, name, input } as Anthropic.ToolUseBlock], "tool_use");

const member = (userId: string, role: string, email: string, displayName: string | null = null) => [
  { pk: "WORKSPACE#pin", sk: `MEMBER#${userId}`, type: "MEMBER", role, email, displayName },
  { pk: `USER#${userId}`, sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP" },
];

beforeEach(() => {
  claude.mockReset();
  vi.mocked(invokeReplyFunction).mockClear();
  delete process.env.MANAGER_REPLY_FUNCTION_NAME;
  resetTable([
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    ...member(ME, "owner", "me@example.com", "Elise"),
    ...member("sam", "staff", "sam@example.com", "Sam"),
    ...member("reader", "viewer", "reader@example.com"),
    { pk: "WORKSPACE#pin", sk: "PROJECT#maf", type: "PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pin" },
    { pk: "PROJECT#maf", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
  ]);
});

const post = (text: string, headers = {}) => request(app).post(`${general}/messages`).set(headers).send({ text });
const messages = async () => (await request(app).get(`${general}/messages`)).body;
// Messages sent in the same millisecond list in either order, so a test finds the manager's by who sent it, not by position.
const latestReport = async () => (await messages()).findLast((message: { report?: object }) => message.report);
const latestFromManager = async () => (await messages()).findLast((message: { sentBy: string }) => message.sentBy === "manager");
const tasks = () => allItems().filter((item) => item.type === "TASK");
/** Do it on everything a report proposed, as the person it acted for (AI-MANAGER.md, Confirming changes). */
const confirmReport = (id: string, userId = "sam") => request(app).post(`${general}/messages/${id}/approve`).set(as(userId)).send({ all: true });

describe("listening after a lull", () => {
  it("waits for a quiet spell, then proposes what's new once, for the person it's for to confirm", async () => {
    await post("I'll call Ena about the trustees by Friday", as("sam"));
    await sweepQuietChannels(new Date());
    expect(claude).not.toHaveBeenCalled();

    claude.mockResolvedValueOnce(calls("add_task", { name: "Call Ena about the trustees", project_id: "maf" })).mockResolvedValueOnce(says("I'd add **Call Ena about the trustees** to MAF."));
    await sweepQuietChannels(later());
    expect(tasks()).toEqual([]);
    const report = await latestReport();
    // Sam spoke last, so it's Sam's to confirm, and Sam is told.
    expect(report).toMatchObject({ sentBy: "manager", text: "I'd add **Call Ena about the trustees** to MAF.", mentions: ["sam"], report: { askedBy: "sam", undone: false, actions: [expect.objectContaining({ kind: "task", status: "proposed", approvable: true })] } });
    for (const decision of ["approve", "decline"]) expect((await request(app).post(`${general}/messages/${report.id}/${decision}`).send({ all: true })).status).toBe(403);
    expect((await request(app).post(`${general}/messages/${report.id}/undo`)).status).toBe(409);
    const confirmed = (await confirmReport(report.id).expect(200)).body;
    expect(confirmed.report.actions).toEqual([expect.objectContaining({ kind: "task", status: "done", undoable: true })]);
    expect(tasks()).toEqual([expect.objectContaining({ name: "Call Ena about the trustees", createdBy: "sam" })]);
    // The chat it read is marked, so the next sweep has nothing new.
    await sweepQuietChannels(later());
    expect(claude).toHaveBeenCalledTimes(2);
  });

  it("says nothing when nothing needs doing", async () => {
    await post("Morning all", as("sam"));
    claude.mockResolvedValueOnce(says("NOTHING"));
    await sweepQuietChannels(later());
    expect((await messages()).map((message: { sentBy: string }) => message.sentBy)).toEqual(["sam"]);
    // Its instructions ask it to name any task it adds: title, assignee and deadline.
    expect(JSON.stringify(claude.mock.calls[0][0].system)).toContain("who it's assigned to (or that no one is yet)");
  });

  it("reads only the new messages as new, with earlier ones for context", async () => {
    await post("Kickoff was great", as("sam"));
    claude.mockResolvedValue(says("NOTHING"));
    await sweepQuietChannels(later());
    await post("Let's add the KAWS show", as("sam"));
    await sweepQuietChannels(later());
    const chat = (claude.mock.calls[1][0].messages[0].content as string);
    expect(chat).toMatch(/## Earlier, for context only\n.*Kickoff was great/);
    expect(chat).toMatch(/## New since you last read\n.*Let's add the KAWS show/);
    expect(chat).not.toMatch(/New since you last read[\s\S]*Kickoff/);
  });

  it("doesn't hear a private chat while its AI switch is off", async () => {
    const chat = await request(app).post("/workspaces/pin/private-chats").send({ userIds: ["sam"] });
    expect(chat.body.ai).toBe(false);
    await request(app).post(`/private-chats/${chat.body.id}/messages`).send({ text: "Make a Project for the gala" });
    await sweepQuietChannels(later());
    expect(claude).not.toHaveBeenCalled();
  });
});

describe("the AI switch", () => {
  const notices = async (path: string) => (await request(app).get(`${path}/messages`)).body.filter((message: { sentBy: string }) => message.sentBy === "manager").map((message: { text: string }) => message.text);

  it("turns a private chat's AI on for anyone in it, says so, and then the manager listens there", async () => {
    const chat = (await request(app).post("/workspaces/pin/private-chats").send({ userIds: ["sam"] })).body;
    const path = `/private-chats/${chat.id}`;
    await request(app).post(`${path}/messages`).send({ text: "Before the AI joined" });
    await request(app).put(`${path}/ai`).set(as("sam")).send({ on: true }).expect(204);
    expect(await notices(path)).toEqual([AI_JOINED]);
    expect((await request(app).get("/workspaces/pin/private-chats")).body[0].ai).toBe(true);

    await request(app).post(`${path}/messages`).send({ text: "Let's add a gala task" });
    claude.mockResolvedValueOnce(says("NOTHING"));
    await sweepQuietChannels(later());
    const read = claude.mock.calls[0][0].messages[0].content as string;
    expect(read).toMatch(/Let's add a gala task/);
    expect(read).not.toMatch(/Before the AI joined/);

    await request(app).put(`${path}/ai`).send({ on: false }).expect(204);
    expect(await notices(path)).toEqual([AI_JOINED, AI_LEFT]);
    await request(app).post(`${path}/messages`).send({ text: "Just between us" });
    await sweepQuietChannels(later());
    expect(claude).toHaveBeenCalledTimes(1);
  });

  it("asks @manager in a private chat only while it's on", async () => {
    process.env.MANAGER_REPLY_FUNCTION_NAME = "reply";
    const chat = (await request(app).post("/workspaces/pin/private-chats").send({ userIds: ["sam"] })).body;
    await request(app).post(`/private-chats/${chat.id}/messages`).send({ text: "@manager are you there?" });
    expect(invokeReplyFunction).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "chat_answer" }));
    await request(app).put(`/private-chats/${chat.id}/ai`).send({ on: true });
    const sent = (await request(app).post(`/private-chats/${chat.id}/messages`).send({ text: "@manager now?" })).body;
    expect(invokeReplyFunction).toHaveBeenCalledWith({ kind: "chat_answer", workspaceId: "pin", chatId: chat.id, messageId: sent.id });
  });

  it("turns #general's off for owners and managers only; off, it reads nothing", async () => {
    await request(app).put(`${general}/ai`).set(as("sam")).send({ on: false }).expect(403);
    await request(app).put(`${general}/ai`).send({ on: false }).expect(204);
    expect((await request(app).get("/workspaces/pin/channels")).body[0].ai).toBe(false);
    expect(await notices(general)).toEqual([AI_LEFT]);
    await post("Add the KAWS show", as("sam"));
    await sweepQuietChannels(later());
    expect(claude).not.toHaveBeenCalled();
  });

  it("does nothing, and says nothing, when it's already that way", async () => {
    await request(app).put(`${general}/ai`).send({ on: true }).expect(204);
    expect(await notices(general)).toEqual([]);
    await request(app).put(`${general}/ai`).send({ on: "yes" }).expect(400);
  });
});

describe("Undo", () => {
  async function reported() {
    await post("We're doing the KAWS show; I'll book the garden", as("sam"));
    claude
      .mockResolvedValueOnce(calls("add_project", { name: "KAWS show" }))
      .mockResolvedValueOnce(calls("save_context", { text: "Sam is booking the garden." }))
      .mockResolvedValueOnce(says("Made **KAWS show** and noted that Sam is booking the garden."));
    await sweepQuietChannels(later());
    const report = await latestReport();
    await confirmReport(report.id).expect(200);
    return report;
  }

  it("removes everything the pass made, for anyone who can post", async () => {
    const report = await reported();
    expect(allItems().some((item) => item.type === "PROJECT" && item.name === "KAWS show")).toBe(true);
    const undone = await request(app).post(`${general}/messages/${report.id}/undo`).set(as("sam"));
    expect(undone.status).toBe(200);
    expect(undone.body.report).toMatchObject({ undone: true, actions: [expect.objectContaining({ status: "undone" }), expect.objectContaining({ status: "undone" })] });
    expect(allItems().some((item) => item.type === "PROJECT" && item.name === "KAWS show")).toBe(false);
    expect(allItems().some((item) => item.kind === "note" && String(item.name).startsWith("Chat notes"))).toBe(false);
    expect((await request(app).post(`${general}/messages/${report.id}/undo`)).status).toBe(409);
  });

  it("isn't for viewers, and lasts a day", async () => {
    const report = await reported();
    expect((await request(app).post(`${general}/messages/${report.id}/undo`).set(as("reader"))).status).toBe(403);
    const item = allItems().find((each) => each.report && each.sk.endsWith(report.id))!;
    await putItem({ ...item, report: { ...(item.report as object), undoUntil: new Date(Date.now() - UNDO_MS).toISOString() } });
    expect((await request(app).post(`${general}/messages/${report.id}/undo`)).status).toBe(409);
  });

  it("adds to the month's Chat notes, and takes only its own lines back out", async () => {
    await reported();
    await post("Launch is March 3", as("sam"));
    claude.mockResolvedValueOnce(calls("save_context", { text: "Launch is March 3." })).mockResolvedValueOnce(says("Noted the March 3 launch."));
    await sweepQuietChannels(later());
    const note = () => allItems().find((item) => item.kind === "note" && String(item.name).startsWith("Chat notes"))!;
    expect(note().body).toMatch(/Sam is booking the garden\.$/);
    const second = await latestReport();
    await confirmReport(second.id).expect(200);
    expect(note().body).toMatch(/Sam is booking the garden\.\n.*Launch is March 3\./);
    await request(app).post(`${general}/messages/${second.id}/undo`).expect(200);
    expect(note().body).toMatch(/Sam is booking the garden\.$/);
  });
});

describe("skipping", () => {
  it("leaves out what the person skips, and Do all makes the rest", async () => {
    await post("New client Oneday; I'll send the brief", as("sam"));
    claude
      .mockResolvedValueOnce(answer([
        { type: "tool_use", id: "a", name: "add_task", input: { name: "Send Oneday the brief", project_id: "maf" } },
        { type: "tool_use", id: "b", name: "save_context", input: { text: "Oneday is a new client." } },
      ] as Anthropic.ContentBlock[], "tool_use"))
      .mockResolvedValueOnce(says("I'd add the task and note the client."));
    await sweepQuietChannels(later());
    const report = await latestReport();
    await request(app).post(`${general}/messages/${report.id}/decline`).set(as("sam")).send({ index: 1 }).expect(200);
    const done = (await confirmReport(report.id).expect(200)).body;
    expect(done.report.actions.map((action: { status: string }) => action.status)).toEqual(["done", "declined"]);
    expect(allItems().some((item) => item.kind === "note")).toBe(false);
  });
});

describe("@manager", () => {
  it("is answered right away, through the reply function", async () => {
    process.env.MANAGER_REPLY_FUNCTION_NAME = "reply";
    const sent = (await post("@manager what's due this week?", as("sam"))).body;
    expect(invokeReplyFunction).toHaveBeenCalledWith({ kind: "chat_answer", workspaceId: "pin", messageId: sent.id });
    claude.mockResolvedValueOnce(says("Nothing's due this week."));
    await listen({ workspaceId: "pin" }, sent.id);
    const reply = await latestFromManager();
    expect(reply).toMatchObject({ sentBy: "manager", text: "Nothing's due this week." });
    expect(reply.report).toBeUndefined();
  });

  it("isn't asked for by a plain mention of the word", async () => {
    process.env.MANAGER_REPLY_FUNCTION_NAME = "reply";
    await post("Ask the manager later", as("sam"));
    expect(invokeReplyFunction).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "chat_answer" }));
  });
});

describe("the daily cap", () => {
  it("stops after the day's passes, saying so once", async () => {
    await putItem({ pk: "WORKSPACE#pin", sk: `CHAT_MANAGER_DAY#${new Date().toISOString().slice(0, 10)}`, type: "CHAT_MANAGER_DAY", used: CHAT_PASSES_PER_DAY, toldThem: false });
    await post("New client: Harbor Studio", as("sam"));
    await sweepQuietChannels(later());
    await post("And another", as("sam"));
    await sweepQuietChannels(later());
    expect(claude).not.toHaveBeenCalled();
    expect((await messages()).filter((message: { sentBy: string }) => message.sentBy === "manager")).toEqual([expect.objectContaining({ text: expect.stringContaining(`${CHAT_PASSES_PER_DAY} times`) })]);
  });
});

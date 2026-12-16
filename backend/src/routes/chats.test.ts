import type Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { askClaude } from "../manager/claude";
import { MANAGER_DAILY_REPLIES } from "../lib/chats";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { resetFiles } from "../test-support/fake-files";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ email: "me@example.com", displayName: null }) }));
// Writes each Claude reply in place, as the reply function would.
vi.mock("../manager/reply-function", async () => ({ invokeReplyFunction: (await import("../manager/reply")).writeReply }));

/** Chats with a space's AI manager on Claude — see AI-MANAGER.md; manager-worker.test.ts covers Ollama. */
const app = createApp();
const claude = vi.mocked(askClaude);

const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });

function answer(content: Anthropic.ContentBlock[], stop_reason: Anthropic.StopReason = "end_turn"): Anthropic.Message {
  return {
    id: "msg",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}
const says = (text: string) => answer([{ type: "text", text, citations: null } as Anthropic.TextBlock]);
const calls = (name: string, input: Record<string, unknown>) => answer([{ type: "tool_use", id: `call-${name}`, name, input } as Anthropic.ToolUseBlock], "tool_use");

beforeEach(() => {
  resetFiles();
  claude.mockReset();
  resetTable([
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health" },
    { pk: me, sk: "DRIVE#area:health#lee", type: "DRIVE_ITEM", kind: "note", name: "Dr. Lee", parentId: null, body: "Blood test due in March", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
    { pk: me, sk: "TASK#walk", type: "TASK", name: "Walk daily", areaIds: ["health"], status: "Backlog" },
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "member", email: "sam@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#reader", type: "MEMBER", role: "viewer", email: "reader@example.com" },
    { pk: "WORKSPACE#pin", sk: "PROJECT#maf", type: "PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pin" },
  ]);
});

async function ask(path: string, text: string, headers: Record<string, string> = {}) {
  const response = await request(app).post(`${path}/chats`).set(headers).send({ text });
  expect(response.status).toBe(201);
  return response.body as { chat: { id: string; visibility: string }; messages: { id: string }[] };
}
const messagesOf = async (path: string, chatId: string, headers: Record<string, string> = {}) => (await request(app).get(`${path}/chats/${chatId}/messages`).set(headers)).body;

describe("a chat with the manager", () => {
  it("answers with the space's documents and open tasks as context", async () => {
    claude.mockResolvedValueOnce(says("Walk daily, and book that blood test."));
    const { chat } = await ask("/areas/health", "What's on my plate?");

    expect(chat.visibility).toBe("private");
    const [question, reply] = await messagesOf("/areas/health", chat.id);
    expect(question).toMatchObject({ role: "user", sentBy: ME, text: "What's on my plate?" });
    expect(reply).toMatchObject({ role: "manager", replyState: "done", text: "Walk daily, and book that blood test.", model: "claude-haiku-5-5" });

    const params = claude.mock.calls[0][0];
    const context = (params.system as Anthropic.TextBlockParam[])[1].text;
    expect(context).toContain('life Area "Health"');
    expect(context).toContain("- Dr. Lee [note, edited 2026-12-01] id: lee");
    expect(context).toContain("- Walk daily (Backlog)");
    expect(params.messages).toEqual([{ role: "user", content: "What's on my plate?" }]);
  });

  it("reads documents through its tools and carries the chat forward", async () => {
    claude.mockResolvedValueOnce(calls("read_document", { id: "lee" })).mockResolvedValueOnce(says("March."));
    const { chat } = await ask("/areas/health", "When's the blood test?");
    const toolTurn = claude.mock.calls[1][0].messages.at(-1)!;
    expect(JSON.stringify(toolTurn.content)).toContain("Blood test due in March");

    claude.mockResolvedValueOnce(says("Anytime."));
    await request(app).post(`/areas/health/chats/${chat.id}/messages`).send({ text: "Thanks!" }).expect(201);
    expect(claude.mock.calls[2][0].messages).toEqual([
      { role: "user", content: "When's the blood test?" },
      { role: "assistant", content: "March." },
      { role: "user", content: "Thanks!" },
    ]);
    expect(await messagesOf("/areas/health", chat.id)).toHaveLength(4);
  });

  it("proposes tasks and notes that are made once confirmed", async () => {
    claude
      .mockResolvedValueOnce(answer([
        { type: "tool_use", id: "a", name: "propose_task", input: { name: "Book blood test", deadline: "2027-03-01", importance: 2 } },
        { type: "tool_use", id: "b", name: "propose_note", input: { name: "Plan", body: "- test" } },
      ] as Anthropic.ContentBlock[], "tool_use"))
      .mockResolvedValueOnce(says("I've proposed a task and a note."));
    const { chat, messages } = await ask("/areas/health", "Track the blood test");
    const replyId = messages[1].id;
    expect(allItems().some((item) => item.name === "Book blood test")).toBe(false);

    const confirmed = await request(app).post(`/areas/health/chats/${chat.id}/messages/${replyId}/confirm`).send({ index: 0 });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.proposals[0]).toMatchObject({ status: "done", confirmedBy: ME });
    const task = allItems().find((item) => item.name === "Book blood test");
    expect(task).toMatchObject({ pk: me, areaIds: ["health"], deadline: "2027-03-01", importance: 2, createdBy: ME });

    await request(app).post(`/areas/health/chats/${chat.id}/messages/${replyId}/confirm`).send({ index: 1 }).expect(200);
    expect(allItems().find((item) => item.name === "Plan")).toMatchObject({ kind: "note", body: "- test" });
    expect((await request(app).post(`/areas/health/chats/${chat.id}/messages/${replyId}/confirm`).send({ index: 0 })).status).toBe(409);
  });

  it("hands bad tool input back to the model to fix", async () => {
    claude.mockResolvedValueOnce(calls("propose_task", { name: "Call Sam", assignee_email: "sam@example.com" })).mockResolvedValueOnce(says("Right, no assignees here."));
    await ask("/areas/health", "Have Sam call");
    const result = (claude.mock.calls[1][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
    expect(result).toMatchObject({ is_error: true, content: "Tasks in a personal space have no assignee" });
  });

  it("marks a reply failed when Claude errors, and lets the user ask again", async () => {
    claude.mockRejectedValueOnce(new Error("boom"));
    const { chat } = await ask("/areas/health", "Hi");
    expect((await messagesOf("/areas/health", chat.id))[1]).toMatchObject({ replyState: "failed", text: "The manager couldn't answer this time. Try again." });
    claude.mockResolvedValueOnce(says("Hi!"));
    await request(app).post(`/areas/health/chats/${chat.id}/messages`).send({ text: "Hi?" }).expect(201);
  });

  it("waits for one reply before the next question", async () => {
    claude.mockResolvedValueOnce(says("Hi"));
    const { chat } = await ask("/areas/health", "Hi");
    const reply = allItems().find((item) => item.role === "manager")!;
    reply.replyState = "working";
    reply.createdAt = new Date().toISOString();
    expect((await request(app).post(`/areas/health/chats/${chat.id}/messages`).send({ text: "Hello?" })).status).toBe(409);
  });

  it("caps replies per person per day", async () => {
    resetTable([...allItems(), { pk: me, sk: `MANAGER_USAGE#${new Date().toISOString().slice(0, 10)}`, type: "MANAGER_USAGE", replies: MANAGER_DAILY_REPLIES }]);
    expect((await request(app).post("/areas/health/chats").send({ text: "Hi" })).status).toBe(429);
    expect(claude).not.toHaveBeenCalled();
  });

  it("isn't for agents acting for the user", async () => {
    expect((await request(app).get("/areas/health/chats").set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
  });

  it("goes with its space", async () => {
    claude.mockResolvedValueOnce(says("Hi"));
    await ask("/areas/health", "Hi");
    await request(app).delete("/areas/health").expect(204);
    expect(allItems().filter((item) => item.sk.startsWith("CHAT"))).toEqual([]);
  });

  it("moves with a project as it's shared, staying private", async () => {
    resetTable([...allItems(), { pk: me, sk: "PROJECT#garden", type: "PROJECT", name: "Garden", areaIds: [] }]);
    claude.mockResolvedValueOnce(says("Hi"));
    const { chat } = await ask("/projects/garden", "Hi");
    await request(app).post("/projects/garden/share").send({}).expect(200);
    expect(allItems().filter((item) => item.sk.startsWith("CHAT")).every((item) => item.pk === "PROJECT#garden")).toBe(true);
    expect((await request(app).get("/projects/garden/chats")).body).toEqual([expect.objectContaining({ id: chat.id, visibility: "private" })]);
    expect(await messagesOf("/projects/garden", chat.id)).toHaveLength(2);
  });
});

describe("chats on a shared space", () => {
  it("are public, can be made private by their starter, and say who sent each message", async () => {
    claude.mockResolvedValueOnce(says("Hi both"));
    const { chat } = await ask("/workspaces/pin", "Hi team");
    expect(chat.visibility).toBe("public");
    expect(claude.mock.calls[0][0].messages).toEqual([{ role: "user", content: "me@example.com: Hi team" }]);
    expect((await request(app).get("/workspaces/pin/chats").set(as("reader"))).body).toHaveLength(1);

    expect((await request(app).put(`/workspaces/pin/chats/${chat.id}`).set(as("sam")).send({ visibility: "private" })).status).toBe(409);
    await request(app).put(`/workspaces/pin/chats/${chat.id}`).send({ visibility: "private", title: "Mine" }).expect(200);
    expect((await request(app).get("/workspaces/pin/chats").set(as("sam"))).body).toEqual([]);
    expect((await request(app).get(`/workspaces/pin/chats/${chat.id}/messages`).set(as("sam"))).status).toBe(404);
  });

  it("let viewers read but not ask", async () => {
    expect((await request(app).post("/workspaces/pin/chats").set(as("reader")).send({ text: "Hi" })).status).toBe(403);
  });

  it("put a Workspace's tasks into its Projects, assigned as proposed", async () => {
    claude
      .mockResolvedValueOnce(calls("propose_task", { name: "Send MAF the brief" }))
      .mockResolvedValueOnce(calls("propose_task", { name: "Send MAF the brief", project_id: "maf", assignee_email: "Sam@example.com" }))
      .mockResolvedValueOnce(says("Proposed."));
    const { chat, messages } = await ask("/workspaces/pin", "Sam sends the brief");
    expect((claude.mock.calls[1][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0].is_error).toBe(true);
    expect(claude.mock.calls[0][0].system).toEqual(expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("- MAF id: maf") })]));

    await request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/confirm`).send({ index: 0 }).expect(200);
    expect(allItems().find((item) => item.name === "Send MAF the brief")).toMatchObject({ pk: "PROJECT#maf", assignedToUserId: "sam", createdBy: ME });
  });

  it("propose a new Workspace Project with its tasks, made in order once confirmed", async () => {
    claude
      .mockResolvedValueOnce(calls("propose_project", { name: "maf" }))
      .mockResolvedValueOnce(
        answer([
          { type: "tool_use", id: "p", name: "propose_project", input: { name: "Website redo" } },
          { type: "tool_use", id: "t", name: "propose_task", input: { name: "Pick a theme", project_id: "proposal:0" } },
        ] as Anthropic.ContentBlock[], "tool_use"),
      )
      .mockResolvedValueOnce(says("Proposed a Project and its first task."));
    const { chat, messages } = await ask("/workspaces/pin", "We're redoing the website");
    expect((claude.mock.calls[1][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0]).toMatchObject({ is_error: true, content: "The Workspace already has a Project called maf" });
    const confirm = (index: number) => request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/confirm`).send({ index });

    expect((await confirm(1)).status).toBe(409);
    const made = await confirm(0);
    expect(made.status).toBe(200);
    const projectId = made.body.proposals[0].resultId as string;
    expect(made.body.proposals[1].fields.projectId).toBe(projectId);
    expect(allItems().find((item) => item.pk === "WORKSPACE#pin" && item.sk === `PROJECT#${projectId}`)).toMatchObject({ name: "Website redo" });
    expect(allItems().find((item) => item.pk === `PROJECT#${projectId}` && item.sk === `MEMBER#${ME}`)).toMatchObject({ role: "owner" });

    await confirm(1).expect(200);
    expect(allItems().find((item) => item.name === "Pick a theme")).toMatchObject({ pk: `PROJECT#${projectId}`, createdBy: ME });
  });

  it("propose Projects only in a Workspace", async () => {
    claude.mockResolvedValueOnce(calls("propose_project", { name: "Gym" })).mockResolvedValueOnce(says("Can't here."));
    await ask("/areas/health", "Start a gym project");
    expect((claude.mock.calls[1][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0].is_error).toBe(true);
  });
});

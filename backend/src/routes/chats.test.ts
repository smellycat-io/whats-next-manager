import type Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagerAction } from "life-dashboard-shared-types";
import { managerActionLabel } from "life-dashboard-task-rules";
import { createApp } from "../app";
import { askClaude } from "../manager/claude";
import { MANAGER_DAILY_REPLIES } from "../lib/chats";
import { MONTHLY_AI_JOBS, jobsThisMonth } from "../lib/ai-jobs";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { putFile, resetFiles } from "../test-support/fake-files";
import { allItems, putItem, resetTable } from "../test-support/fake-table";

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
/** Do it on every change a reply proposed (AI-MANAGER.md, Confirming changes). */
const confirmAll = (path: string, chatId: string, replyId: string, headers: Record<string, string> = {}) =>
  request(app).post(`${path}/chats/${chatId}/messages/${replyId}/approve`).set(headers).send({ all: true });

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
    expect(context).toContain("- Walk daily (Backlog, id walk)");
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

  it("adds tasks and notes once the person confirms them, and undoes them", async () => {
    claude
      .mockResolvedValueOnce(answer([
        { type: "tool_use", id: "a", name: "add_task", input: { name: "Book blood test", deadline: "2027-03-01", importance: 2 } },
        { type: "tool_use", id: "b", name: "add_note", input: { name: "Plan", body: "- test" } },
      ] as Anthropic.ContentBlock[], "tool_use"))
      .mockResolvedValueOnce(says("Added a task and a note."));
    const { chat, messages } = await ask("/areas/health", "Track the blood test");
    const replyId = messages[1].id;
    expect(allItems().some((item) => item.name === "Book blood test" || item.name === "Plan")).toBe(false);
    const [, proposed] = await messagesOf("/areas/health", chat.id);
    expect(proposed.actions).toEqual([expect.objectContaining({ kind: "task", status: "proposed", approvable: true }), expect.objectContaining({ kind: "note", status: "proposed" })]);
    await confirmAll("/areas/health", chat.id, replyId).expect(200);
    expect(allItems().find((item) => item.name === "Book blood test")).toMatchObject({ pk: me, areaIds: ["health"], deadline: "2027-03-01", importance: 2, createdBy: ME });
    expect(allItems().find((item) => item.name === "Plan")).toMatchObject({ kind: "note", body: "- test" });
    const [, reply] = await messagesOf("/areas/health", chat.id);
    expect(reply.actions).toEqual([
      expect.objectContaining({ kind: "task", status: "done", confirmedBy: ME, undoable: true }),
      expect.objectContaining({ kind: "note", status: "done", undoable: true }),
    ]);

    const undo = (index: number) => request(app).post(`/areas/health/chats/${chat.id}/messages/${replyId}/undo`).send({ index });
    expect((await undo(0)).body.actions[0]).toMatchObject({ status: "undone", undoable: false });
    expect(allItems().some((item) => item.name === "Book blood test")).toBe(false);
    await undo(1).expect(200);
    expect(allItems().some((item) => item.name === "Plan")).toBe(false);
    expect((await undo(0)).status).toBe(409);
  });

  it("changes a task once the person confirms it, says which and how, and undoes it while nobody's changed it since", async () => {
    claude.mockResolvedValueOnce(calls("update_task", { task_id: "walk", name: "Walk 30 minutes daily", deadline: "2027-02-01", status: "Done" })).mockResolvedValueOnce(says("Changed."));
    const { chat, messages } = await ask("/areas/health", "I walked, and make it 30 minutes");
    const replyId = messages[1].id;
    const [, proposed] = await messagesOf("/areas/health", chat.id);
    expect(proposed.actions).toEqual([
      expect.objectContaining({ kind: "task_update", status: "proposed", approvable: true, fields: expect.objectContaining({ name: "Walk daily", changes: 'renamed to "Walk 30 minutes daily", due 2027-02-01, marked done' }) }),
    ]);
    expect(allItems().find((item) => item.sk === "TASK#walk")).toMatchObject({ name: "Walk daily", status: "Backlog" });

    await confirmAll("/areas/health", chat.id, replyId).expect(200);
    const changed = allItems().find((item) => item.sk === "TASK#walk")!;
    expect(changed).toMatchObject({ name: "Walk 30 minutes daily", deadline: "2027-02-01", status: "Done", completed: true });
    expect(changed.completedAt).toEqual(expect.any(String));

    const undo = () => request(app).post(`/areas/health/chats/${chat.id}/messages/${replyId}/undo`).send({ index: 0 });
    await undo().expect(200);
    const restored = allItems().find((item) => item.sk === "TASK#walk")!;
    expect(restored).toMatchObject({ name: "Walk daily", status: "Backlog", completed: false });
    // Fields it didn't have are cleared again.
    expect(restored).not.toHaveProperty("deadline");
    expect(restored).not.toHaveProperty("completedAt");

    // Done again, then changed by hand: Undo leaves the person's change alone.
    claude.mockResolvedValueOnce(calls("update_task", { task_id: "walk", importance: 3 })).mockResolvedValueOnce(says("Changed."));
    const again = await ask("/areas/health", "Make walking priority 3");
    await confirmAll("/areas/health", again.chat.id, again.messages[1].id).expect(200);
    await request(app).put("/tasks/walk").send({ importance: 5 }).expect(200);
    const refused = await request(app).post(`/areas/health/chats/${again.chat.id}/messages/${again.messages[1].id}/undo`).send({ index: 0 });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toContain("changed since");
  });

  it("tells the model at once when update_task names a task that isn't there", async () => {
    claude.mockResolvedValueOnce(calls("update_task", { task_id: "nope", name: "x" })).mockResolvedValueOnce(says("I couldn't find it."));
    const { chat } = await ask("/areas/health", "Rename it");
    const sent = JSON.stringify(claude.mock.calls[1][0].messages.at(-1));
    expect(sent).toContain("No task here has the id nope");
    const [, reply] = await messagesOf("/areas/health", chat.id);
    expect(reply.actions ?? []).toEqual([]);
  });

  it("adds a task whose cost is unknown, or known", async () => {
    claude
      .mockResolvedValueOnce(answer([
        { type: "tool_use", id: "a", name: "add_task", input: { name: "Get insurance quotes", cost_unknown: true } },
        { type: "tool_use", id: "b", name: "add_task", input: { name: "Pay the vet", estimated_cost: 180, cost_unknown: true } },
      ] as Anthropic.ContentBlock[], "tool_use"))
      .mockResolvedValueOnce(says("Added both."));
    const { chat, messages } = await ask("/areas/health", "Insurance, no idea what it costs, and the vet is $180");
    await confirmAll("/areas/health", chat.id, messages[1].id).expect(200);
    const [, reply] = await messagesOf("/areas/health", chat.id);
    expect(allItems().find((item) => item.name === "Get insurance quotes")).toMatchObject({ costUnknown: true });
    expect(allItems().find((item) => item.name === "Pay the vet")).toMatchObject({ estimatedCost: 180 });
    expect(allItems().find((item) => item.name === "Pay the vet")?.costUnknown).toBeUndefined();
    expect(reply.actions.map((action: { fields: object }) => action.fields)).toEqual([
      expect.objectContaining({ costUnknown: 1 }),
      expect.objectContaining({ estimatedCost: 180 }),
    ]);
  });

  it("files documents into folders it proposes, nested by kind, once confirmed, and undoes it in order", async () => {
    const note = (await request(app).post("/areas/health/drive").send({ kind: "note", name: "Dr Lee visit", body: "notes" }).expect(201)).body;
    // A proposed folder is promised its id, so the next proposals can file into it.
    const folderIdIn = (params: { messages: Anthropic.MessageParam[] }) => /\(id ([\w-]+)\)/.exec(JSON.stringify(params.messages.at(-1)!.content))![1];
    claude
      .mockResolvedValueOnce(calls("add_folder", { name: "Meeting notes" }))
      .mockImplementationOnce(async (params) => calls("add_folder", { name: "Dr Lee", parent_folder_id: folderIdIn(params) }))
      .mockImplementationOnce(async (params) => calls("move_document", { id: note.id, folder_id: folderIdIn(params) }))
      .mockResolvedValueOnce(says("Filed it."));
    const { chat, messages } = await ask("/areas/health", "File this");
    expect(allItems().some((item) => item.kind === "folder")).toBe(false);
    await confirmAll("/areas/health", chat.id, messages[1].id).expect(200);
    const folders = allItems().filter((item) => item.kind === "folder");
    const top = folders.find((item) => item.name === "Meeting notes")!;
    const inner = folders.find((item) => item.name === "Dr Lee")!;
    expect(inner.parentId).toBe(top.sk.split("#").at(-1));
    expect(allItems().find((item) => item.name === "Dr Lee visit")!.parentId).toBe(inner.sk.split("#").at(-1));
    const [, reply] = await messagesOf("/areas/health", chat.id);
    expect(reply.actions.map((action: { kind: string }) => action.kind)).toEqual(["folder", "folder", "move"]);
    expect(reply.actions[2].fields).toMatchObject({ name: "Dr Lee visit", folderName: "Dr Lee" });

    const undo = (index: number) => request(app).post(`/areas/health/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index });
    expect((await undo(1)).status).toBe(409); // Not while the note's in it.
    await undo(2).expect(200);
    expect(allItems().find((item) => item.name === "Dr Lee visit")!.parentId).toBeUndefined();
    await undo(1).expect(200);
    await undo(0).expect(200);
    expect(allItems().some((item) => item.kind === "folder")).toBe(false);
  });

  it("says why a confirmed change can't be made, and leaves it waiting", async () => {
    claude.mockResolvedValueOnce(calls("update_task", { task_id: "walk", assignee_email: "sam@example.com" })).mockResolvedValueOnce(says("I'd give it to Sam."));
    const { chat, messages } = await ask("/areas/health", "Give walking to Sam");
    const refused = await request(app).post(`/areas/health/chats/${chat.id}/messages/${messages[1].id}/approve`).send({ index: 0 }).expect(409);
    expect(refused.body.message).toContain("Tasks in a personal space have no assignee");
    const [, reply] = await messagesOf("/areas/health", chat.id);
    expect(reply.actions[0]).toMatchObject({ status: "proposed", approvable: true });
  });

  it("files a dump with Sonnet: attachments named for the model, and a long paste", async () => {
    claude.mockResolvedValue(says("Filed."));
    const response = await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee"] });
    expect(response.status).toBe(201);
    expect(response.body.messages[0]).toMatchObject({ text: "", attachments: [{ id: "lee", name: "Dr. Lee" }] });
    expect(response.body.chat.title).toBe("Attached Dr. Lee");
    expect(claude.mock.calls[0][0]).toMatchObject({ model: "claude-sonnet-5-5", messages: [{ role: "user", content: '[Attached, in Documents: "Dr. Lee" (id: lee)]' }] });

    await ask("/areas/health", "x".repeat(2_500));
    expect(claude.mock.calls[1][0].model).toBe("claude-sonnet-5-5");
    expect((await request(app).post("/areas/health/chats").send({ attachmentIds: ["nope"] })).status).toBe(400);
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
    expect((await request(app).get("/workspaces/pin/chats").set(as("sam"))).body).toHaveLength(1);

    expect((await request(app).put(`/workspaces/pin/chats/${chat.id}`).set(as("sam")).send({ visibility: "private" })).status).toBe(409);
    await request(app).put(`/workspaces/pin/chats/${chat.id}`).send({ visibility: "private", title: "Mine" }).expect(200);
    expect((await request(app).get("/workspaces/pin/chats").set(as("sam"))).body).toEqual([]);
    expect((await request(app).get(`/workspaces/pin/chats/${chat.id}/messages`).set(as("sam"))).status).toBe(404);
  });

  it("do only what the asker's role allows (PERMISSIONS.md)", async () => {
    putItem({ pk: "WORKSPACE#pin", sk: "MEMBER#counter", type: "MEMBER", role: "finance", email: "counter@example.com" });
    claude.mockResolvedValueOnce(calls("add_task", { name: "Pay the hall", project_id: "maf" })).mockResolvedValueOnce(says("I can't add tasks for you."));
    const { chat, messages } = await ask("/workspaces/pin", "Add a task to pay the hall", as("counter"));
    const refused = await confirmAll("/workspaces/pin", chat.id, messages[1].id, as("counter")).expect(409);
    expect(refused.body.message).toContain("The person asking can't change tasks there");
    expect(allItems().some((item) => item.name === "Pay the hall")).toBe(false);
  });

  it("wait for the person who asked: no one else can confirm or skip their changes", async () => {
    claude.mockResolvedValueOnce(calls("add_task", { name: "Send MAF the brief", project_id: "maf" })).mockResolvedValueOnce(says("I'd add it."));
    const { chat, messages } = await ask("/workspaces/pin", "Track the brief");
    const path = `/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}`;
    for (const decision of ["approve", "decline"]) expect((await request(app).post(`${path}/${decision}`).set(as("sam")).send({ all: true })).status).toBe(403);
    expect((await request(app).post(`${path}/approve`).send({})).status).toBe(400);
    expect(allItems().some((item) => item.name === "Send MAF the brief")).toBe(false);
    await request(app).post(`${path}/approve`).send({ index: 0 }).expect(200);
    expect(allItems().find((item) => item.name === "Send MAF the brief")).toMatchObject({ pk: "PROJECT#maf", createdBy: ME });
  });

  it("are out of viewers' and partners' reach (PERMISSIONS.md)", async () => {
    putItem({ pk: "WORKSPACE#pin", sk: "MEMBER#daniel", type: "MEMBER", role: "partner", email: "daniel@example.com" });
    for (const who of ["reader", "daniel"]) {
      expect((await request(app).get("/workspaces/pin/chats").set(as(who))).status).toBe(404);
      expect((await request(app).post("/workspaces/pin/chats").set(as(who)).send({ text: "Hi" })).status).toBe(404);
    }
  });

  it("put a Workspace's tasks into its Projects, assigned", async () => {
    claude
      .mockResolvedValueOnce(calls("add_task", { name: "Send MAF the brief" }))
      .mockResolvedValueOnce(calls("add_task", { name: "Send MAF the brief", project_id: "maf", assignee_email: "Sam@example.com" }))
      .mockResolvedValueOnce(says("I'd add it."));
    const { chat, messages } = await ask("/workspaces/pin", "Sam sends the brief");
    // The one with no Project goes back to the model at once; the other is proposed, and made.
    expect(JSON.stringify(claude.mock.calls[1][0].messages.at(-1))).toContain("project_id says which Project");
    await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(200);
    expect(claude.mock.calls[0][0].system).toEqual(expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("- MAF id: maf") })]));
    expect(allItems().find((item) => item.name === "Send MAF the brief")).toMatchObject({ pk: "PROJECT#maf", assignedToUserId: "sam", createdBy: ME });
  });

  it("say in the reply which task they'd add, who it's for and when it's due", async () => {
    putItem({ pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "member", email: "sam@example.com", displayName: "Sam Lee" });
    claude
      .mockResolvedValueOnce(calls("add_task", { name: "Send the brief", project_id: "maf", assignee_email: "sam@example.com", deadline: "2027-01-10" }))
      .mockResolvedValueOnce(calls("add_task", { name: "Book the hall", project_id: "maf" }))
      .mockResolvedValueOnce(calls("add_task", { name: "Call Curt", project_id: "maf", assignee_email: "curt@example.com" }))
      .mockResolvedValueOnce(says("I'd add two tasks."));
    const { chat, messages } = await ask("/workspaces/pin", "Sam sends the brief by Jan 10; someone books the hall; Curt calls");
    // Someone not on the Project goes back to the model at once, not onto the reply.
    expect(JSON.stringify(claude.mock.calls[3][0].messages.at(-1))).toContain("curt@example.com isn't on that Project");
    const labels = async () => (await messagesOf("/workspaces/pin", chat.id))[1].actions.map((action: ManagerAction) => managerActionLabel(action));
    expect(await labels()).toEqual(["Add task: Send the brief (due 2027-01-10, for Sam Lee)", "Add task: Book the hall (unassigned)"]);
    await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(200);
    expect(await labels()).toEqual(["Added task: Send the brief (due 2027-01-10, for Sam Lee)", "Added task: Book the hall (unassigned)"]);
    // Its instructions ask it to say the same in its own words.
    expect(JSON.stringify(claude.mock.calls[0][0].system)).toContain("who it's assigned to (or that no one is yet)");
  });

  it("set what a task waits on, found by name, behind Do it, with Undo", async () => {
    putItem({ pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", completed: false });
    putItem({ pk: "PROJECT#maf", sk: "TASK#deck", type: "TASK", name: "Finish the deck", status: "To Do", completed: false });
    claude.mockResolvedValueOnce(calls("update_task", { task_id: "brief", waits_on: ["finish the DECK"] })).mockResolvedValueOnce(says("I'd make it wait on the deck."));
    const { chat, messages } = await ask("/workspaces/pin", "The brief waits on the deck");
    const [, proposed] = await messagesOf("/workspaces/pin", chat.id);
    expect(proposed.actions[0]).toMatchObject({ status: "proposed", fields: { name: "Send the brief", changes: 'waits on "Finish the deck"' } });
    expect(allItems().find((item) => item.sk === "TASK#brief")).not.toHaveProperty("blockedByTaskIds");

    await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ blockedByTaskIds: ["deck"] });
    await request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index: 0 }).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ blockedByTaskIds: [] });

    // read_task shows it, so the model can keep what's there when it changes the list.
    putItem({ ...allItems().find((item) => item.sk === "TASK#brief")!, blockedByTaskIds: ["deck"] });
    claude.mockResolvedValueOnce(calls("read_task", { task_id: "brief" })).mockResolvedValueOnce(says("It waits on the deck."));
    await ask("/workspaces/pin", "What's the brief waiting on?");
    expect(JSON.stringify(claude.mock.calls.at(-1)![0].messages.at(-1))).toContain('Waits on: \\"Finish the deck\\" (task_id deck)');
  });

  it("read which epic a task is in, by name", async () => {
    putItem({ pk: "WORKSPACE#pin", sk: "EPIC#trust", type: "EPIC", name: "Form the MAF trust", ownerUserId: "sam", status: "Open", taskIds: ["brief"] });
    putItem({ pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", completed: false, projectId: "maf", epicId: "trust" });
    claude.mockResolvedValueOnce(calls("read_task", { task_id: "brief" })).mockResolvedValueOnce(says("It's part of forming the trust."));
    await ask("/workspaces/pin", "What's the brief part of?");
    expect(JSON.stringify(claude.mock.calls.at(-1)![0].messages.at(-1))).toContain('Mini-project: \\"Form the MAF trust\\"');
  });

  it("set a task's Lead and who's Involved, someone invited included, behind Do it, with Undo", async () => {
    putItem({ pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", completed: false, projectId: "maf" });
    putItem({ pk: "WORKSPACE#pin", sk: "EMAIL_INVITE#curt@example.com", type: "EMAIL_INVITE", email: "curt@example.com", role: "staff" });
    claude
      .mockResolvedValueOnce(calls("update_task", { task_id: "brief", assignee_email: "Curt@example.com", involved_emails: ["sam@example.com", "reader@example.com"] }))
      .mockResolvedValueOnce(says("I'd give it to Curt with Sam and the reader."));
    const { chat, messages } = await ask("/workspaces/pin", "Curt leads the brief; Sam and the reader help");
    const [, proposed] = await messagesOf("/workspaces/pin", chat.id);
    expect(proposed.actions[0]).toMatchObject({ status: "proposed", fields: { changes: "Lead Curt@example.com, involved sam@example.com, reader@example.com" } });

    await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ assignedToUserId: "invite:curt@example.com", involvedUserIds: ["sam", "reader"] });
    await request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index: 0 }).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ involvedUserIds: [] });
    expect(allItems().find((item) => item.sk === "TASK#brief")).not.toHaveProperty("assignedToUserId");
  });

  it("ask which task is meant when a name matches several, and say when none does", async () => {
    putItem({ pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", completed: false });
    putItem({ pk: "PROJECT#maf", sk: "TASK#deck1", type: "TASK", name: "Draft the deck", status: "To Do", completed: false });
    putItem({ pk: "PROJECT#maf", sk: "TASK#deck2", type: "TASK", name: "Polish the deck", status: "To Do", completed: false });
    putItem({ pk: "PROJECT#maf", sk: "TASK#old", type: "TASK", name: "Old deck", status: "Done", completed: true });
    claude
      .mockResolvedValueOnce(calls("update_task", { task_id: "brief", waits_on: ["deck"] }))
      .mockResolvedValueOnce(calls("update_task", { task_id: "brief", waits_on: ["budget"] }))
      .mockResolvedValueOnce(says("Which deck: Draft the deck or Polish the deck?"));
    const { chat } = await ask("/workspaces/pin", "The brief waits on the deck");
    const several = JSON.stringify(claude.mock.calls[1][0].messages.at(-1));
    expect(several).toContain('matches several tasks: \\"Draft the deck\\" (task_id deck1), \\"Polish the deck\\" (task_id deck2). Ask the person which one they mean');
    // A done task isn't offered by name.
    expect(several).not.toContain("Old deck");
    expect(JSON.stringify(claude.mock.calls[2][0].messages.at(-1))).toContain('No open task here is called \\"budget\\"');
    const [, reply] = await messagesOf("/workspaces/pin", chat.id);
    expect(reply.actions ?? []).toEqual([]);
  });

  it("reassign and reprioritize a Workspace Project's task, never one in a personal space", async () => {
    putItem({ pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", completed: false });
    claude.mockResolvedValueOnce(calls("update_task", { task_id: "brief", assignee_email: "sam@example.com", importance: 2, description: "Use the new deck" })).mockResolvedValueOnce(says("Changed."));
    const { chat, messages } = await ask("/workspaces/pin", "Sam takes the brief");
    await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#brief")).toMatchObject({ assignedToUserId: "sam", importance: 2, description: "Use the new deck" });
    const [, reply] = await messagesOf("/workspaces/pin", chat.id);
    expect(reply.actions[0]).toMatchObject({ kind: "task_update", status: "done", undoable: true, fields: expect.objectContaining({ name: "Send the brief", projectId: "maf" }) });
    await request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index: 0 }).expect(200);
    const restored = allItems().find((item) => item.sk === "TASK#brief")!;
    for (const field of ["assignedToUserId", "importance", "description"]) expect(restored).not.toHaveProperty(field);

    claude.mockResolvedValueOnce(calls("update_task", { task_id: "walk", assignee_email: "sam@example.com" })).mockResolvedValueOnce(says("Hmm."));
    const personal = await ask("/areas/health", "Give walking to Sam");
    expect((await confirmAll("/areas/health", personal.chat.id, personal.messages[1].id)).body.message).toContain("no assignee");
  });

  it("propose a new Workspace Project and tasks in it, in one reply, made in order once confirmed; an empty one can be undone", async () => {
    claude
      .mockResolvedValueOnce(calls("add_project", { name: "maf" }))
      .mockResolvedValueOnce(calls("add_project", { name: "Website redo" }))
      .mockImplementationOnce(async (params) => {
        const promised = /\(id ([\w-]+)\)/.exec(JSON.stringify(params.messages.at(-1)!.content))![1];
        return calls("add_task", { name: "Pick a theme", project_id: promised });
      })
      .mockResolvedValueOnce(says("I'd make a Project and its first task."));
    const { chat, messages } = await ask("/workspaces/pin", "We're redoing the website");
    expect(allItems().some((item) => item.name === "Website redo" || item.name === "Pick a theme")).toBe(false);
    expect((await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(409)).body.message).toContain("The Workspace already has a Project called maf");
    const [, reply] = await messagesOf("/workspaces/pin", chat.id);
    expect(reply.actions.map((action: { status: string }) => action.status)).toEqual(["proposed", "done", "done"]);
    const projectId = reply.actions[1].resultId as string;
    expect(allItems().find((item) => item.pk === "WORKSPACE#pin" && item.sk === `PROJECT#${projectId}`)).toMatchObject({ name: "Website redo" });
    expect(allItems().find((item) => item.pk === `PROJECT#${projectId}` && item.sk === `MEMBER#${ME}`)).toMatchObject({ role: "owner" });
    expect(allItems().find((item) => item.name === "Pick a theme")).toMatchObject({ pk: `PROJECT#${projectId}`, createdBy: ME });

    const undo = (index: number) => request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index });
    expect((await undo(1)).status).toBe(409);
    await undo(2).expect(200);
    await undo(1).expect(200);
    expect(allItems().some((item) => item.pk === `PROJECT#${projectId}`)).toBe(false);
  });

  it("read and change a Project's tracker, following its template, and undo the changes", async () => {
    await putItem({ pk: "PROJECT#maf", sk: "TRACKER_ROW#row1", type: "TRACKER_ROW", tab: "programs", position: 1, cells: { name: "Carousel", notes: "Sources: 12/1." }, updatedAt: "2026-12-01T00:00:00Z", updatedBy: ME });
    claude
      .mockResolvedValueOnce(calls("read_tracker", { project_id: "maf" }))
      .mockResolvedValueOnce(calls("update_tracker_rows", { project_id: "maf", rows: [{ row_id: "row1", cells: { deadlines: "Spring 2027", notes: "Sources: 12/1, 12/16." } }] }))
      .mockResolvedValueOnce(calls("add_tracker_rows", { project_id: "maf", rows: [{ tab: "assets", cells: { name: "Painting", value: "50000", ownership: "Maybe" } }] }))
      .mockResolvedValueOnce(calls("add_tracker_rows", { project_id: "maf", rows: [{ tab: "assets", cells: { name: "Painting", value: "50000", ownership: "Promised" } }] }))
      .mockResolvedValueOnce(says("Updated the carousel and added the painting."));
    const { chat, messages } = await ask("/workspaces/pin", "Notes from today");

    const read = (claude.mock.calls[1][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0].content as string;
    expect(read).toContain("- row_id row1\n  name: Carousel\n  notes: Sources: 12/1.");
    expect(allItems().find((item) => item.sk === "TRACKER_ROW#row1")!.cells).toEqual({ name: "Carousel", notes: "Sources: 12/1." });
    // The painting marked "Maybe" doesn't follow the template, so it waits; the rest is made.
    expect((await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(409)).body.message).toContain("Owned or promised must be one");
    expect(allItems().find((item) => item.sk === "TRACKER_ROW#row1")!.cells).toEqual({ name: "Carousel", deadlines: "Spring 2027", notes: "Sources: 12/1, 12/16." });
    expect(allItems().find((item) => item.type === "TRACKER_ROW" && (item.cells as Record<string, string>).name === "Painting")).toMatchObject({ pk: "PROJECT#maf", tab: "assets" });

    const undo = (index: number) => request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index });
    await undo(0).expect(200);
    expect(allItems().find((item) => item.sk === "TRACKER_ROW#row1")!.cells).toEqual({ name: "Carousel", notes: "Sources: 12/1." });
    await undo(2).expect(200);
    expect(allItems().some((item) => item.type === "TRACKER_ROW" && (item.cells as Record<string, string>).name === "Painting")).toBe(false);
    expect((await request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${messages[1].id}/undo`).set(as("reader")).send({ index: 0 })).status).toBe(404);
  });

  it("import a tracker spreadsheet into an empty tracker, and read spreadsheets", async () => {
    const bytes = readFileSync(join(__dirname, "../../../packages/task-rules/src/__fixtures__/tracker.xlsx"));
    putFile("drive/sheet", bytes.length, new Uint8Array(bytes));
    await putItem({ pk: "WORKSPACE#pin", sk: "DRIVE#sheet", type: "DRIVE_ITEM", kind: "file", name: "Tracker.xlsx", parentId: null, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size: bytes.length, uploadState: "ready", createdAt: "2026-12-16T00:00:00Z", updatedAt: "2026-12-16T00:00:00Z" });
    claude
      .mockResolvedValueOnce(calls("read_document", { id: "sheet" }))
      .mockResolvedValueOnce(calls("import_tracker", { document_id: "sheet", project_id: "maf" }))
      .mockResolvedValueOnce(calls("import_tracker", { document_id: "sheet", project_id: "maf" }))
      .mockResolvedValueOnce(says("Imported."));
    const { chat, messages } = await ask("/workspaces/pin", "Here's the tracker");

    const result = (n: number) => (claude.mock.calls[n][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
    expect(result(1).content).toContain("## Sheet: Programs\nName\tQ'S TO FILL IN");
    expect(result(2).content).toBe("Waiting for the person's OK: it isn't done yet.");
    // The second import finds the tracker no longer empty.
    expect((await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(409)).body.message).toContain("That tracker already has rows");
    expect(allItems().filter((item) => item.pk === "PROJECT#maf" && item.type === "TRACKER_ROW")).toHaveLength(4);
    const [, reply] = await messagesOf("/workspaces/pin", chat.id);
    expect(reply.actions).toEqual([expect.objectContaining({ kind: "tracker_import", undoable: false }), expect.objectContaining({ status: "proposed" })]);
  });

  it("make Projects only in a Workspace", async () => {
    // An Area's manager has no such tool, so it's told at once rather than proposing it.
    claude.mockResolvedValueOnce(calls("add_project", { name: "Gym" })).mockResolvedValueOnce(says("Can't here."));
    await ask("/areas/health", "Start a gym project");
    expect((claude.mock.calls[1][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0].is_error).toBe(true);
  });

  it("read and unzip a zip into a folder named after it, keeping its folders and skipping Mac junk, and undo it", async () => {
    const bytes = readFileSync(join(__dirname, "../../../packages/task-rules/src/__fixtures__/documents.zip"));
    putFile("drive/zip", bytes.length, new Uint8Array(bytes));
    await putItem({ pk: "WORKSPACE#pin", sk: "DRIVE#zip", type: "DRIVE_ITEM", kind: "file", name: "Board pack.zip", parentId: null, mimeType: "application/x-zip-compressed", size: bytes.length, uploadState: "ready", createdAt: "2026-12-16T00:00:00Z", updatedAt: "2026-12-16T00:00:00Z" });
    claude
      .mockResolvedValueOnce(calls("read_document", { id: "zip" }))
      .mockResolvedValueOnce(calls("unzip_file", { id: "zip" }))
      .mockResolvedValueOnce(calls("unzip_file", { id: "nope" }))
      .mockResolvedValueOnce(says("Unzipped."));
    const { chat, messages } = await ask("/workspaces/pin", "Open the board pack");

    const result = (n: number) => (claude.mock.calls[n][0].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
    expect(result(1).content).toContain('Zip "Board pack.zip" (id: zip) holds 5 files');
    expect((await confirmAll("/workspaces/pin", chat.id, messages[1].id).expect(409)).body.message).toContain("unzip");

    const drive = () => allItems().filter((item) => item.pk === "WORKSPACE#pin" && item.type === "DRIVE_ITEM");
    const named = (name: string) => drive().find((item) => item.name === name)!;
    const idOf = (name: string) => (named(name).sk as string).slice("DRIVE#".length);
    expect(named("Board pack")).toMatchObject({ kind: "folder" });
    expect(named("Board")).toMatchObject({ kind: "folder", parentId: idOf("Board pack") });
    expect(named("Minutes.txt")).toMatchObject({ kind: "file", parentId: idOf("Board"), mimeType: "text/plain", uploadState: "ready", size: 14 });
    expect(named("Budget.csv")).toMatchObject({ parentId: idOf("Plans"), mimeType: "text/csv" });
    expect(named("Readme.md")).toMatchObject({ parentId: idOf("Board pack") });
    expect(drive().some((item) => item.name === ".DS_Store" || item.name === "._Minutes.txt")).toBe(false);

    const [, reply] = await messagesOf("/workspaces/pin", chat.id);
    expect(reply.actions).toEqual([expect.objectContaining({ kind: "unzip", undoable: true, fields: expect.objectContaining({ folderName: "Board pack", files: 3 }) }), expect.objectContaining({ status: "proposed" })]);
    await request(app).post(`/workspaces/pin/chats/${chat.id}/messages/${reply.id}/undo`).send({ index: 0 }).expect(200);
    expect(drive().map((item) => item.name)).toEqual(["Board pack.zip"]);
  });
});

describe("Home's manager", () => {
  beforeEach(() => {
    putItem({ pk: me, sk: "PRIORITY_LEVEL#growth", type: "PRIORITY_LEVEL", name: "Growth", order: 3 });
    putItem({ pk: me, sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP" });
  });
  const replyWith = (calls: { name: string; input: Record<string, unknown> }[]) =>
    claude
      .mockResolvedValueOnce(answer(calls.map((call, at) => ({ type: "tool_use", id: `t${at}`, ...call })) as Anthropic.ContentBlock[], "tool_use"))
      .mockResolvedValueOnce(says("Done, and some of it is waiting for you."));
  const approve = (chatId: string, messageId: string, index: number) => request(app).post(`/homes/me/chats/${chatId}/messages/${messageId}/approve`).send({ index });
  const named = (name: string) => allItems().find((item) => item.name === name);

  it("sees every space, and asks before every change, its own included", async () => {
    replyWith([
      { name: "add_area", input: { name: "My MBA", priority_level_id: "growth" } },
      { name: "add_personal_project", input: { name: "What's Next" } },
      { name: "add_task", input: { space: "project:maf", name: "Follow up with Daniel" } },
      { name: "add_note", input: { space: "home", name: "Meeting with Daniel", body: "Deferred to Feb" } },
      { name: "add_workspace", input: { name: "Oneday" } },
    ]);
    const { chat, messages } = await ask("/homes/me", "Notes from my meeting with Daniel");

    const context = (claude.mock.calls[0][0].system as { text: string }[]).map((block) => block.text).join("\n");
    expect(context).toContain("This is the person's own");
    expect(context).toContain("- Health [life]: area:health");
    expect(context).toContain("- PIN (owner): workspace:pin");
    expect(context).toContain("  - MAF: project:maf");
    expect(context).toContain("- Growth: growth");

    // Nothing is made yet, not even Home's own note.
    for (const waiting of ["My MBA", "What's Next", "Follow up with Daniel", "Meeting with Daniel", "Oneday"]) expect(named(waiting)).toBeUndefined();
    const [, reply] = await messagesOf("/homes/me", chat.id);
    expect(reply.actions.map((action: { kind: string; status: string }) => `${action.kind} ${action.status}`)).toEqual([
      "area proposed",
      "project proposed",
      "task proposed",
      "note proposed",
      "workspace proposed",
    ]);
    expect(reply.actions[0]).toMatchObject({ approvable: true });
    expect(reply.actions[0].tool).toBeUndefined();

    for (const index of [0, 1, 2, 3, 4]) await approve(chat.id, messages[1].id, index).expect(200);
    expect(named("Meeting with Daniel")?.sk).toMatch(/^DRIVE#home:/);
    expect(named("My MBA")).toMatchObject({ pk: me, type: "AREA", kind: "life", defaultPriorityLevelId: "growth" });
    expect(named("What's Next")).toMatchObject({ pk: me, type: "PROJECT" });
    expect(named("Follow up with Daniel")).toMatchObject({ pk: "PROJECT#maf" });
    const oneday = named("Oneday");
    expect(oneday).toMatchObject({ type: "WORKSPACE", createdBy: ME });
    expect(allItems().find((item) => item.pk === oneday?.pk && item.sk === `MEMBER#${ME}`)).toMatchObject({ role: "owner", email: "me@example.com" });
    await approve(chat.id, messages[1].id, 0).expect(409);

    const undo = (index: number) => request(app).post(`/homes/me/chats/${chat.id}/messages/${messages[1].id}/undo`).send({ index });
    for (const index of [0, 1, 2, 3, 4]) await undo(index).expect(200);
    expect(allItems().some((item) => ["My MBA", "What's Next", "Follow up with Daniel", "Meeting with Daniel", "Oneday"].includes(item.name as string))).toBe(false);
  });

  it("files into a space it proposed, once that's approved first", async () => {
    claude
      .mockResolvedValueOnce(calls("add_area", { name: "My MBA", priority_level_id: "growth" }))
      // The model files into the Area it was promised, by the id the tool result gave it.
      .mockImplementationOnce(async (request) => {
        const promised = JSON.stringify(request.messages.at(-1)!.content);
        return calls("add_task", { space: /area:[\w-]+/.exec(promised)![0], name: "Email Oneday about February" });
      })
      .mockResolvedValueOnce(says("Both wait for your OK."));
    const { chat, messages } = await ask("/homes/me", "Make my MBA an Area and remind me to email Oneday");
    const [, reply] = await messagesOf("/homes/me", chat.id);
    expect(reply.actions.map((action: { kind: string; status: string }) => `${action.kind} ${action.status}`)).toEqual(["area proposed", "task proposed"]);
    // The task waits on the Area.
    expect((await approve(chat.id, messages[1].id, 1)).status).toBe(409);
    await approve(chat.id, messages[1].id, 0).expect(200);
    await approve(chat.id, messages[1].id, 1).expect(200);
    const area = named("My MBA")!;
    expect(named("Email Oneday about February")).toMatchObject({ pk: me, areaIds: [(area.sk as string).replace("AREA#", "")] });
  });

  it("asks before changing an Area every time, and Do all confirms what's still waiting", async () => {
    replyWith([
      { name: "add_task", input: { space: "area:health", name: "Book physio" } },
      { name: "add_task", input: { space: "area:health", name: "Buy vitamins" } },
      { name: "add_task", input: { space: "area:health", name: "Stretch" } },
    ]);
    const { chat, messages } = await ask("/homes/me", "Health stuff");
    const [, reply] = await messagesOf("/homes/me", chat.id);
    expect(reply.actions.map((action: { status: string }) => action.status)).toEqual(["proposed", "proposed", "proposed"]);
    expect(reply.actions[0].alwaysAllowArea).toBeUndefined();

    await request(app).post(`/homes/me/chats/${chat.id}/messages/${messages[1].id}/decline`).send({ index: 1 }).expect(200);
    const all = (await confirmAll("/homes/me", chat.id, messages[1].id).expect(200)).body;
    expect(all.actions.map((action: { status: string }) => action.status)).toEqual(["done", "declined", "done"]);
    expect(named("Book physio")).toMatchObject({ areaIds: ["health"] });
    expect(named("Buy vitamins")).toBeUndefined();
    // Nothing is left waiting, so Do all again changes nothing.
    expect((await confirmAll("/homes/me", chat.id, messages[1].id).expect(200)).body.actions).toEqual(all.actions);
    // There's no always-allow any more.
    expect((await request(app).get("/homes/me/allowed-areas")).status).toBe(404);
  });

  it("can be told no", async () => {
    replyWith([{ name: "add_task", input: { space: "workspace:pin", name: "Draft PEN budget", project_id: "maf" } }]);
    const { chat, messages } = await ask("/homes/me", "PEN budget");
    const declined = (await request(app).post(`/homes/me/chats/${chat.id}/messages/${messages[1].id}/decline`).send({ index: 0 }).expect(200)).body;
    expect(declined.actions[0]).toMatchObject({ status: "declined", approvable: false });
    expect(named("Draft PEN budget")).toBeUndefined();
  });

  it("is only ever the caller's own", async () => {
    expect((await request(app).get(`/homes/${ME}/chats`)).status).toBe(404);
    expect((await request(app).get("/homes/me/chats").set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
  });
});

describe("an Area's manager (AREAS.md, Dashboard)", () => {
  beforeEach(() => {
    // Filed under Health: a personal project, and a shared one where I'm only a Viewer. PIN and its MAF were filed there before Workspaces couldn't be (AREAS.md, Filing).
    putItem({ pk: me, sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP", areaIds: ["health"] });
    putItem({ pk: me, sk: "PROJECT_MEMBERSHIP#maf", type: "PROJECT_MEMBERSHIP", areaIds: ["health"] });
    putItem({ pk: me, sk: "PROJECT#physio", type: "PROJECT", name: "Physio", areaIds: ["health"] });
    putItem({ pk: "PROJECT#gala", sk: "METADATA", type: "PROJECT", name: "Gala" });
    putItem({ pk: "PROJECT#gala", sk: `MEMBER#${ME}`, type: "MEMBER", role: "viewer", email: "me@example.com" });
    putItem({ pk: me, sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP", areaIds: ["health"] });
  });
  const replyWith = (calls: { name: string; input: Record<string, unknown> }[]) =>
    claude
      .mockResolvedValueOnce(answer(calls.map((call, at) => ({ type: "tool_use", id: `t${at}`, ...call })) as Anthropic.ContentBlock[], "tool_use"))
      .mockResolvedValueOnce(says("Done, and some of it is waiting for you."));
  const named = (name: string) => allItems().find((item) => item.name === name);

  it("works in the Area and the projects filed under it, never a Workspace's, asking before each change", async () => {
    replyWith([
      { name: "add_task", input: { name: "Stretch" } },
      { name: "add_task", input: { space: "project:physio", name: "Book physio" } },
      { name: "add_task", input: { space: "project:maf", name: "Draft MAF update" } },
      { name: "add_task", input: { space: "project:gala", name: "Seat the donors" } },
    ]);
    const { chat, messages } = await ask("/areas/health", "Notes");

    const context = (claude.mock.calls[0][0].system as { text: string }[]).map((block) => block.text).join("\n");
    expect(context).toContain("one of the person's life Areas");
    expect(context).toContain("- Physio [project, owner]: project:physio");
    expect(context).not.toContain("workspace:pin");
    expect(context).not.toContain("project:maf");
    // A Viewer's role doesn't include the manager.
    expect(context).not.toContain("project:gala");
    const offered = (claude.mock.calls[0][0].tools as { name: string }[]).map((tool) => tool.name);
    expect(offered).toContain("add_personal_project");
    expect(offered).not.toContain("add_area");

    for (const waiting of ["Stretch", "Book physio"]) expect(named(waiting)).toBeUndefined();
    const toolResults = JSON.stringify(claude.mock.calls[1][0].messages.at(-1)!.content);
    expect(toolResults).toContain("isn't filed under this Area");

    const [, reply] = await messagesOf("/areas/health", chat.id);
    expect(reply.actions.map((action: { kind: string; status: string }) => `${action.kind} ${action.status}`)).toEqual(["task proposed", "task proposed"]);
    await confirmAll("/areas/health", chat.id, messages[1].id).expect(200);
    expect(named("Stretch")).toMatchObject({ pk: me, areaIds: ["health"] });
    expect(named("Book physio")).toMatchObject({ pk: me, projectId: "physio" });
    expect(named("Draft MAF update")).toBeUndefined();
  });

  it("makes a new project filed under the Area, once approved", async () => {
    replyWith([{ name: "add_personal_project", input: { name: "Custody hearing", area_id: "elsewhere" } }]);
    const { chat, messages } = await ask("/areas/health", "A new case");
    expect(named("Custody hearing")).toBeUndefined();
    await request(app).post(`/areas/health/chats/${chat.id}/messages/${messages[1].id}/approve`).send({ index: 0 }).expect(200);
    expect(named("Custody hearing")).toMatchObject({ pk: me, type: "PROJECT", areaIds: ["health"] });
  });
});

describe("decisions on Home's proposals", () => {
  it("wait until the reply is finished, so the manager's saving can't undo them", async () => {
    putItem({ pk: me, sk: "PRIORITY_LEVEL#growth", type: "PRIORITY_LEVEL", name: "Growth", order: 3 });
    claude.mockResolvedValueOnce(calls("add_area", { name: "My MBA", priority_level_id: "growth" })).mockResolvedValueOnce(says("Waiting on you."));
    const { chat, messages } = await ask("/homes/me", "Make my MBA an Area");
    const reply = allItems().find((item) => item.messageId === messages[1].id)!;
    putItem({ ...reply, replyState: "working" });
    expect((await request(app).post(`/homes/me/chats/${chat.id}/messages/${messages[1].id}/approve`).send({ index: 0 })).status).toBe(409);
    putItem({ ...reply, replyState: "done" });
    await request(app).post(`/homes/me/chats/${chat.id}/messages/${messages[1].id}/approve`).send({ index: 0 }).expect(200);
  });
});

describe("AI jobs (PRICING.md)", () => {
  const month = () => new Date().toISOString().slice(0, 7);
  const jobsItem = (jobs: number, at = month()) => ({ pk: me, sk: `MANAGER_JOBS#${at}`, type: "MANAGER_JOBS", jobs });
  const withNotes = (...extra: Record<string, unknown>[]) =>
    resetTable([...allItems(), { pk: me, sk: "DRIVE#area:health#kim", type: "DRIVE_ITEM", kind: "note", name: "Dr. Kim", parentId: null, body: "Knee", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" }, ...extra] as never);
  const used = async () => (await request(app).get("/manager/jobs")).body;

  it("counts each attached file as a job, and says so on the reply", async () => {
    withNotes();
    claude.mockResolvedValue(says("Filed."));
    const { chat } = (await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee", "kim"] }).expect(201)).body;
    expect((await messagesOf("/areas/health", chat.id))[1]).toMatchObject({ replyState: "done", jobsUsed: 2 });
    expect(await used()).toEqual({ month: month(), used: 2, limit: MONTHLY_AI_JOBS });
  });

  it("counts a long paste as one, and plain questions as none", async () => {
    claude.mockResolvedValue(says("Noted."));
    const { chat } = await ask("/areas/health", "Hi");
    expect((await messagesOf("/areas/health", chat.id))[1].jobsUsed).toBeNull();
    await ask("/areas/health", "x".repeat(2_500));
    expect((await used()).used).toBe(1);
  });

  it("counts a job that read over 150,000 tokens once more", async () => {
    const long = says("Filed.");
    long.usage = { ...long.usage, input_tokens: 20_000, cache_read_input_tokens: 140_000 } as Anthropic.Usage;
    claude.mockResolvedValue(long);
    const { chat } = (await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee"] }).expect(201)).body;
    expect((await messagesOf("/areas/health", chat.id))[1].jobsUsed).toBe(2);
  });

  it("refuses files that would go past the month's jobs, and still answers questions", async () => {
    withNotes(jobsItem(MONTHLY_AI_JOBS - 1));
    const refused = await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee", "kim"] });
    expect(refused.status).toBe(429);
    expect(refused.body.message).toBe("That's this month's AI jobs");
    expect(claude).not.toHaveBeenCalled();
    claude.mockResolvedValue(says("Hi"));
    await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee"] }).expect(201);
    await ask("/areas/health", "Hi");
    expect((await used()).used).toBe(MONTHLY_AI_JOBS);
  });

  it("never counts Ollama replies", async () => {
    const area = allItems().find((item) => item.sk === "AREA#health")!;
    area.managerEngine = "ollama";
    resetTable([...allItems(), jobsItem(MONTHLY_AI_JOBS)] as never);
    await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee"] }).expect(201);
    expect((await used()).used).toBe(MONTHLY_AI_JOBS);
  });

  it("starts each month afresh", async () => {
    resetTable([...allItems(), jobsItem(MONTHLY_AI_JOBS, "2026-11")] as never);
    expect((await jobsThisMonth(ME, new Date("2026-11-30T23:59:00Z"))).used).toBe(MONTHLY_AI_JOBS);
    expect((await jobsThisMonth(ME, new Date("2026-12-01T00:00:00Z"))).used).toBe(0);
  });

  it("isn't for agents acting for the user", async () => {
    expect((await request(app).get("/manager/jobs").set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
  });
});

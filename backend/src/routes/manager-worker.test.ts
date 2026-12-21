import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { askClaude } from "../manager/claude";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { resetFiles } from "../test-support/fake-files";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: vi.fn() }));

/** The AI manager on Ollama: replies queued for the user's Mac worker — see AI-MANAGER.md. */
const app = createApp();

const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const worker = { [TEST_ACTOR_HEADER]: "agent" };
const WORKER = { workerId: "mac" };
const reply = () => allItems().find((item) => item.role === "manager")!;

beforeEach(() => {
  resetFiles();
  vi.mocked(askClaude).mockReset();
  resetTable([
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health", managerEngine: "ollama" },
    { pk: me, sk: "DRIVE#area:health#lee", type: "DRIVE_ITEM", kind: "note", name: "Dr. Lee", parentId: null, body: "Blood test due in March", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
    { pk: me, sk: "DRIVE#area:health#scan", type: "DRIVE_ITEM", kind: "file", name: "Results.pdf", parentId: null, mimeType: "application/pdf", size: 10, uploadState: "ready", createdAt: "2026-12-01T00:00:00Z" },
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN", createdBy: ME },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "owner", email: "sam@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#kim", type: "MEMBER", role: "member", email: "kim@example.com" },
  ]);
});

async function ask(path: string, text: string, headers: Record<string, string> = {}) {
  const response = await request(app).post(`${path}/chats`).set(headers).send({ text });
  expect(response.status).toBe(201);
  return response.body as { chat: { id: string }; messages: { id: string; replyState: string; engine: string }[] };
}
const claim = () => request(app).post("/manager/claim").set(worker).send(WORKER);
const tool = (messageId: string, name: string, input: unknown, body = WORKER) =>
  request(app).post(`/manager/messages/${messageId}/tools`).set(worker).send({ ...body, name, input });

describe("the manager on Ollama", () => {
  it("queues replies for the owner's Mac, with no Claude call and no daily cap", async () => {
    const { messages } = await ask("/areas/health", "When's the blood test?");
    expect(messages[1]).toMatchObject({ replyState: "queued", engine: "ollama" });
    expect(allItems().find((item) => item.sk === `MANAGER_QUEUE#${messages[1].id}`)?.pk).toBe(me);
    expect(askClaude).not.toHaveBeenCalled();
    expect(allItems().some((item) => item.type === "MANAGER_USAGE")).toBe(false);
  });

  it("lets the worker claim a reply once, with the context and tools to answer it", async () => {
    const { messages } = await ask("/areas/health", "When's the blood test?");
    const claimed = await claim();
    expect(claimed.status).toBe(200);
    expect(claimed.body.messageId).toBe(messages[1].id);
    expect(claimed.body.system).toContain('life Area "Health"');
    expect(claimed.body.messages).toEqual([{ role: "user", content: "When's the blood test?" }]);
    expect(claimed.body.tools.map((tool: { function: { name: string } }) => tool.function.name)).toContain("read_document");
    expect(reply()).toMatchObject({ replyState: "working", claimedBy: "mac" });
    expect((await claim()).status).toBe(204);
  });

  it("runs tools for the claiming worker only, as the person who asked, keeping what they propose on the reply", async () => {
    const { messages } = await ask("/areas/health", "Track the blood test");
    const id = messages[1].id;
    await claim();

    expect((await tool(id, "read_document", { id: "lee" })).body).toMatchObject({ content: expect.stringContaining("Blood test due in March"), images: [], isError: false });
    expect((await tool(id, "read_document", { id: "scan" })).body.content).toContain("can't be read this way yet");
    expect((await tool(id, "add_task", {})).body).toMatchObject({ isError: true, content: "name is required" });
    await tool(id, "add_task", { name: "Book blood test" }).expect(200);
    // A change waits on the reply for the person to confirm, as with Claude.
    expect(reply().actions).toEqual([expect.objectContaining({ kind: "task", status: "proposed", fields: { name: "Book blood test" } })]);
    expect(allItems().some((item) => item.name === "Book blood test")).toBe(false);
    expect((await tool(id, "read_document", { id: "lee" }, { workerId: "other" })).status).toBe(409);
  });

  it("takes the answer, clears the queue, and lets what it proposed be confirmed and undone", async () => {
    const { chat, messages } = await ask("/areas/health", "Track the blood test");
    const id = messages[1].id;
    await claim();
    await tool(id, "add_task", { name: "Book blood test" });
    await request(app).post(`/manager/messages/${id}/reply`).set(worker).send({ ...WORKER, text: "Added it.", model: "qwen" }).expect(204);

    expect(allItems().some((item) => item.sk.startsWith("MANAGER_QUEUE#"))).toBe(false);
    const shown = (await request(app).get(`/areas/health/chats/${chat.id}/messages`)).body[1];
    expect(shown).toMatchObject({ replyState: "done", text: "Added it.", model: "qwen", engine: "ollama", actions: [expect.objectContaining({ approvable: true })] });
    await request(app).post(`/areas/health/chats/${chat.id}/messages/${id}/approve`).send({ index: 0 }).expect(200);
    expect(allItems().find((item) => item.name === "Book blood test")).toMatchObject({ pk: me, areaIds: ["health"], createdBy: ME });
    await request(app).post(`/areas/health/chats/${chat.id}/messages/${id}/undo`).send({ index: 0 }).expect(200);
    expect(allItems().some((item) => item.name === "Book blood test")).toBe(false);
  });

  it("records a failed run", async () => {
    const { messages } = await ask("/areas/health", "Hi");
    await claim();
    await request(app).post(`/manager/messages/${messages[1].id}/reply`).set(worker).send({ ...WORKER, failed: true, text: "Ollama isn't running" }).expect(204);
    expect(reply()).toMatchObject({ replyState: "failed", text: "Your Mac couldn't answer this time: Ollama isn't running. Try again." });
  });

  it("waits for the Mac as long as it takes, but gives up on a run that goes quiet", async () => {
    const { chat } = await ask("/areas/health", "Hi");
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    reply().createdAt = hourAgo;
    const shown = async () => (await request(app).get(`/areas/health/chats/${chat.id}/messages`)).body[1].replyState;
    expect(await shown()).toBe("queued");
    await claim();
    reply().heartbeatAt = hourAgo;
    expect(await shown()).toBe("failed");
  });

  it("drops queue entries whose chat is gone", async () => {
    const { chat } = await ask("/areas/health", "Hi");
    await request(app).delete(`/areas/health/chats/${chat.id}`).expect(204);
    expect((await claim()).status).toBe(204);
    expect(allItems().some((item) => item.sk.startsWith("MANAGER_QUEUE#"))).toBe(false);
  });
});

describe("a shared space's model", () => {
  it("is Claude until an owner chooses Ollama, which their Mac then answers", async () => {
    expect((await request(app).get("/workspaces/pin/manager").set(as("kim"))).body).toEqual({ engine: "claude", answeredBy: ME });
    expect((await request(app).put("/workspaces/pin/manager").set(as("kim")).send({ engine: "claude" })).status).toBe(403);
    expect((await request(app).put("/workspaces/pin/manager").set(as("sam")).send({ engine: "ollama" })).body).toEqual({ engine: "ollama", answeredBy: "sam" });

    const { messages } = await ask("/workspaces/pin", "Hi", as("kim"));
    expect(allItems().find((item) => item.sk === `MANAGER_QUEUE#${messages[1].id}`)?.pk).toBe("USER#sam");
  });

  it("sends Claude replies to the reply function", async () => {
    expect((await request(app).put("/workspaces/pin/manager").send({ engine: "gpt" })).status).toBe(400);
    const { messages } = await ask("/workspaces/pin", "Hi");
    expect(messages[1].engine).toBe("claude");
    expect(allItems().some((item) => item.sk.startsWith("MANAGER_QUEUE#"))).toBe(false);
  });
});

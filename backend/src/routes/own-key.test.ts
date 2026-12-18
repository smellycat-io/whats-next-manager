import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { MONTHLY_AI_JOBS } from "../lib/ai-jobs";
import { MANAGER_DAILY_REPLIES } from "../lib/chats";
import { askClaude, checkAnthropicKey } from "../manager/claude";
import { writeReply } from "../manager/reply";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../lib/token-crypto", () => import("../test-support/fake-crypto"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn(), checkAnthropicKey: vi.fn() }));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ email: "me@example.com", displayName: null }) }));
vi.mock("../manager/reply-function", async () => ({ invokeReplyFunction: (await import("../manager/reply")).writeReply }));

/** A person's own Anthropic key (PRICING.md, Pro with your own key). */
const app = createApp();
const claude = vi.mocked(askClaude);
const check = vi.mocked(checkAnthropicKey);

const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const KEY = "sk-ant-api03-secret-abcd";
const today = () => new Date().toISOString().slice(0, 10);
const month = () => new Date().toISOString().slice(0, 7);

const says = (text: string) =>
  ({
    id: "msg",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "text", text, citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  }) as unknown as Anthropic.Message;

beforeEach(() => {
  claude.mockReset();
  check.mockReset();
  resetTable([
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health" },
    { pk: me, sk: "DRIVE#area:health#lee", type: "DRIVE_ITEM", kind: "note", name: "Dr. Lee", parentId: null, body: "Blood test", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "member", email: "sam@example.com" },
  ]);
});

async function saveKey() {
  check.mockResolvedValueOnce(true);
  return request(app).put("/settings/anthropic-key").send({ key: ` ${KEY} ` });
}

describe("saving a key", () => {
  it("checks it with Anthropic, keeps it encrypted, and shows only its last 4", async () => {
    expect((await request(app).get("/settings/anthropic-key")).body).toEqual({ last4: null });
    const saved = await saveKey();
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ last4: "abcd" });
    expect(check).toHaveBeenCalledWith(KEY);
    expect(JSON.stringify(allItems())).not.toContain(KEY);
    expect((await request(app).get("/settings/anthropic-key")).body).toEqual({ last4: "abcd" });
    expect(JSON.stringify((await request(app).get("/settings")).body)).not.toContain("abcd");
  });

  it("refuses a key Anthropic rejects, or that isn't a key", async () => {
    check.mockResolvedValueOnce(false);
    const refused = await request(app).put("/settings/anthropic-key").send({ key: KEY });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe("Anthropic refused that key");
    expect((await request(app).put("/settings/anthropic-key").send({ key: "two words" })).status).toBe(400);
    expect((await request(app).get("/settings/anthropic-key")).body).toEqual({ last4: null });
  });

  it("keeps the rest of the settings, and can be removed", async () => {
    await request(app).put("/settings").send({ previews: ["budget"] });
    await saveKey();
    expect((await request(app).get("/settings")).body.previews).toEqual(["budget"]);
    expect((await request(app).delete("/settings/anthropic-key")).body).toEqual({ last4: null });
    expect(allItems().find((item) => item.type === "SETTINGS")).not.toHaveProperty("anthropicKey");
  });

  it("isn't for agents acting for the user", async () => {
    expect((await request(app).get("/settings/anthropic-key").set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
  });
});

describe("replies on the asker's own key", () => {
  it("run on it and count toward neither the daily cap nor the jobs pool", async () => {
    await saveKey();
    resetTable([
      ...allItems(),
      { pk: me, sk: `MANAGER_USAGE#${today()}`, type: "MANAGER_USAGE", replies: MANAGER_DAILY_REPLIES },
      { pk: me, sk: `MANAGER_JOBS#${month()}`, type: "MANAGER_JOBS", jobs: MONTHLY_AI_JOBS },
    ] as never);
    claude.mockResolvedValue(says("Filed."));
    const { chat } = (await request(app).post("/areas/health/chats").send({ attachmentIds: ["lee"] }).expect(201)).body;

    expect(claude.mock.calls[0][1]).toBe(KEY);
    const [, reply] = (await request(app).get(`/areas/health/chats/${chat.id}/messages`)).body;
    expect(reply).toMatchObject({ replyState: "done", jobsUsed: null });
    expect(allItems().find((item) => item.messageId === reply.id)).toMatchObject({ paidBy: "own-key" });
    expect(allItems().find((item) => item.sk === `MANAGER_JOBS#${month()}`)!.jobs).toBe(MONTHLY_AI_JOBS);
  });

  it("fail when Anthropic refuses the key, without falling back to ours", async () => {
    await saveKey();
    claude.mockRejectedValueOnce(new Anthropic.AuthenticationError(401, {}, "invalid x-api-key", new Headers()));
    const { chat } = (await request(app).post("/areas/health/chats").send({ text: "Hi" }).expect(201)).body;
    const [, reply] = (await request(app).get(`/areas/health/chats/${chat.id}/messages`)).body;
    expect(reply).toMatchObject({ replyState: "failed", text: "Your API key was refused. Check it in Settings." });
    expect(claude).toHaveBeenCalledTimes(1);
  });

  it("fail if the key is removed before the reply runs", async () => {
    await saveKey();
    claude.mockResolvedValueOnce(says("Hi"));
    const { chat } = (await request(app).post("/areas/health/chats").send({ text: "Hi" }).expect(201)).body;
    // As if the reply function hadn't run yet when the key went.
    const reply = allItems().find((item) => item.role === "manager")!;
    reply.replyState = "queued";
    await request(app).delete("/settings/anthropic-key").expect(200);
    await writeReply({ space: { kind: "area", id: "health", ownerId: ME }, chatId: chat.id, replySk: reply.sk });
    expect(allItems().find((item) => item.sk === reply.sk)).toMatchObject({ replyState: "failed", text: "Your API key was refused. Check it in Settings." });
  });

  it("are paid by the person who asks on a shared space, never its owner", async () => {
    await saveKey();
    claude.mockResolvedValue(says("Hi Sam"));
    await request(app).post("/workspaces/pin/chats").set(TEST_USER_HEADER, "sam").send({ text: "Hi" }).expect(201);
    expect(claude.mock.calls[0][1]).toBeUndefined();
    expect(allItems().find((item) => item.sk === `MANAGER_USAGE#${today()}` && item.pk === "USER#sam")).toMatchObject({ replies: 1 });
  });
});

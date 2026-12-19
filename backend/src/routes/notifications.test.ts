import type Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { askClaude } from "../manager/claude";
import { listen } from "../manager/listener";
import { invokeReplyFunction } from "../manager/reply-function";
import { notifyMessage } from "../notify/chat-notifications";
import { sendWebPush, webPushKeys } from "../notify/web-push";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: vi.fn(async () => undefined), askForImportanceGuess: vi.fn(async () => undefined) }));
vi.mock("../notify/web-push", () => ({ webPushKeys: vi.fn(async () => ({ publicKey: "public-key", privateKey: "private", subject: "mailto:team@example.com" })), sendWebPush: vi.fn(async () => true) }));

/** Desktop notifications for team chat (CHAT.md, Notifications). */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const sent = vi.mocked(sendWebPush);
const general = "/workspaces/pin/channels/general";
const subscription = (name: string) => ({ endpoint: `https://push.example.com/${name}`, keys: { p256dh: "p256", auth: "auth" } });

const member = (userId: string, role: string, displayName: string) => [
  { pk: "WORKSPACE#pin", sk: `MEMBER#${userId}`, type: "MEMBER", role, email: `${userId}@example.com`, displayName },
  { pk: `USER#${userId}`, sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP" },
];

beforeEach(async () => {
  sent.mockClear();
  sent.mockResolvedValue(true);
  vi.mocked(invokeReplyFunction).mockClear();
  delete process.env.MANAGER_REPLY_FUNCTION_NAME;
  resetTable([{ pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" }, ...member(ME, "owner", "Elise"), ...member("sam", "staff", "Sam"), ...member("bo", "staff", "Bo")]);
  for (const userId of [ME, "sam", "bo"]) await request(app).post("/push/devices").set(as(userId)).send({ subscription: subscription(userId) });
});

/** Who got a notification, and what it said. */
const pushes = () => sent.mock.calls.map(([device, message]) => ({ to: device.subscription.endpoint.split("/").pop(), ...message }));

async function postIn(path: string, text: string, userId = ME) {
  const message = (await request(app).post(`${path}/messages`).set(as(userId)).send({ text })).body;
  return message.id as string;
}

describe("devices", () => {
  it("are added once per browser and removed by their owner", async () => {
    const again = await request(app).post("/push/devices").send({ subscription: subscription(ME) });
    expect(again.status).toBe(201);
    expect(allItems().filter((item) => item.type === "PUSH_TOKEN" && item.pk === `USER#${ME}`)).toHaveLength(1);
    await request(app).delete(`/push/devices/${again.body.id}`).expect(204);
    expect(allItems().some((item) => item.type === "PUSH_TOKEN" && item.pk === `USER#${ME}`)).toBe(false);
  });

  it("must be real push subscriptions, and are out of an agent's reach", async () => {
    expect((await request(app).post("/push/devices").send({ subscription: { endpoint: "http://insecure.example.com" } })).status).toBe(400);
    resetTable([...allItems(), { pk: `USER#${ME}`, sk: "DELEGATE#agent", type: "DELEGATE" }]);
    expect((await request(app).post("/push/devices").set(TEST_ACTOR_HEADER, "agent").send({ subscription: subscription("agent") })).status).toBe(403);
  });

  it("subscribe with the public key, which isn't there until the keys are set", async () => {
    expect((await request(app).get("/push/key")).body).toEqual({ publicKey: "public-key" });
    vi.mocked(webPushKeys).mockResolvedValueOnce(null);
    expect((await request(app).get("/push/key")).status).toBe(404);
  });
});

describe("who's notified", () => {
  it("in a private chat: everyone in it but the sender, by name", async () => {
    const chat = (await request(app).post("/workspaces/pin/private-chats").send({ userIds: ["sam"] })).body;
    const id = await postIn(`/private-chats/${chat.id}`, "Lunch?");
    await notifyMessage({ workspaceId: "pin", chatId: chat.id }, id);
    expect(pushes()).toEqual([{ to: "sam", title: "Elise", body: "Lunch?", url: `/#chat/pin/${chat.id}`, tag: chat.id }]);
  });

  it("in a group chat, the title names the chat", async () => {
    const chat = (await request(app).post("/workspaces/pin/private-chats").send({ userIds: ["sam", "bo"] })).body;
    await notifyMessage({ workspaceId: "pin", chatId: chat.id }, await postIn(`/private-chats/${chat.id}`, "Hi both"));
    expect(pushes().map((push) => [push.to, push.title]).sort()).toEqual([
      ["bo", "Elise, to you and Sam"],
      ["sam", "Elise, to you and Bo"],
    ]);
  });

  it("in #general: only @mentions, unless someone chooses every message", async () => {
    await notifyMessage({ workspaceId: "pin" }, await postIn(general, "Morning all"));
    expect(pushes()).toEqual([]);
    await notifyMessage({ workspaceId: "pin" }, await postIn(general, "@Sam can you take this?"));
    expect(pushes()).toEqual([expect.objectContaining({ to: "sam", title: "Elise in PIN #general" })]);

    sent.mockClear();
    await request(app).put(`${general}/notify`).set(as("bo")).send({ level: "all" }).expect(204);
    expect((await request(app).get("/workspaces/pin/channels").set(as("bo"))).body[0].notify).toBe("all");
    await notifyMessage({ workspaceId: "pin" }, await postIn(general, "Morning again"));
    expect(pushes().map((push) => push.to)).toEqual(["bo"]);
  });

  it("not in a muted chat, and the level must be one of the three", async () => {
    const chat = (await request(app).post("/workspaces/pin/private-chats").send({ userIds: ["sam"] })).body;
    expect(chat.notify).toBe("all");
    await request(app).put(`/private-chats/${chat.id}/notify`).set(as("sam")).send({ level: "muted" }).expect(204);
    await notifyMessage({ workspaceId: "pin", chatId: chat.id }, await postIn(`/private-chats/${chat.id}`, "Lunch?"));
    expect(pushes()).toEqual([]);
    expect((await request(app).put(`/private-chats/${chat.id}/notify`).send({ level: "loud" })).status).toBe(400);
  });

  it("drops a device its push service says is gone", async () => {
    sent.mockResolvedValueOnce(false);
    await notifyMessage({ workspaceId: "pin" }, await postIn(general, "@Sam hello"));
    expect(allItems().some((item) => item.type === "PUSH_TOKEN" && item.pk === "USER#sam")).toBe(false);
  });

  it("cuts a long message to 150 characters", async () => {
    await notifyMessage({ workspaceId: "pin" }, await postIn(general, `@Sam ${"x".repeat(300)}`));
    expect(pushes()[0].body).toHaveLength(150);
    expect(pushes()[0].body.endsWith("…")).toBe(true);
  });
});

describe("sending", () => {
  it("happens in the background after a post", async () => {
    process.env.MANAGER_REPLY_FUNCTION_NAME = "reply";
    const id = await postIn(general, "Hello");
    expect(invokeReplyFunction).toHaveBeenCalledWith({ kind: "chat_notify", workspaceId: "pin", messageId: id });
  });

  it("tells whoever asked @manager that it answered", async () => {
    const id = await postIn(general, "@manager what's due?", "sam");
    vi.mocked(askClaude).mockResolvedValueOnce({ id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: "Nothing this week.", citations: null }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } as unknown as Anthropic.Message);
    await listen({ workspaceId: "pin" }, id);
    expect(pushes()).toEqual([expect.objectContaining({ to: "sam", title: "Manager in PIN #general", body: "Nothing this week." })]);
  });
});

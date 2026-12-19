import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { mentionsIn } from "../lib/conversations";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));

/** Team chat: #general and private chats on a Workspace (CHAT.md). */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const general = "/workspaces/pin/channels/general";

const member = (userId: string, role: string, email: string, displayName: string | null = null) => [
  { pk: "WORKSPACE#pin", sk: `MEMBER#${userId}`, type: "MEMBER", role, email, displayName },
  { pk: `USER#${userId}`, sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP" },
];

beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    ...member(ME, "owner", "me@example.com", "Elise"),
    ...member("sam", "staff", "sam@example.com", "Sam Lee"),
    ...member("kit", "staff", "kit@example.com"),
    ...member("reader", "viewer", "reader@example.com"),
  ]),
);

const post = (path: string, text: string, headers = {}) => request(app).post(`${path}/messages`).set(headers).send({ text });
const messages = async (path: string, headers = {}, query = "") => (await request(app).get(`${path}/messages${query}`).set(headers)).body;

describe("#general", () => {
  it("is made with the Workspace's chat, and everyone on it talks there", async () => {
    expect((await request(app).get("/workspaces/pin/channels")).body).toEqual([{ id: "general", name: "general", ai: true, notify: "mentions", unread: 0, mentions: 0 }]);
    const sent = await post(general, "Kickoff is Monday", as("sam"));
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ sentBy: "sam", text: "Kickoff is Monday", editedAt: null, deleted: false });
    expect(await messages(general)).toMatchObject([{ text: "Kickoff is Monday" }]);
  });

  it("lets viewers read but not post, and keeps out everyone else", async () => {
    await post(general, "Hi", as("sam"));
    expect(await messages(general, as("reader"))).toHaveLength(1);
    expect((await post(general, "Me too", as("reader"))).status).toBe(403);
    expect((await request(app).get(`${general}/messages`).set(as("stranger"))).status).toBe(404);
    expect((await request(app).get(`${general}/messages`).set(TEST_ACTOR_HEADER, "agent")).status).toBe(404);
    expect((await request(app).get("/workspaces/pin/channels/random/messages")).status).toBe(404);
  });

  it("pages: the newest 50, then older, and new ones after the last seen", async () => {
    for (let i = 0; i < 55; i++) await post(general, `Message ${i}`);
    const newest = await messages(general);
    expect(newest).toHaveLength(50);
    expect(newest.at(-1).text).toBe("Message 54");
    const older = await messages(general, {}, `?before=${encodeURIComponent(newest[0].id)}`);
    expect(older.map((message: { text: string }) => message.text)).toEqual(["Message 0", "Message 1", "Message 2", "Message 3", "Message 4"]);
    await post(general, "Fresh", as("sam"));
    expect((await messages(general, {}, `?after=${encodeURIComponent(newest.at(-1).id)}`)).map((message: { text: string }) => message.text)).toEqual(["Fresh"]);
  });

  it("counts unread messages and @mentions, and the read mark only moves forward", async () => {
    const first = (await post(general, "@Elise can you look?", as("sam"))).body;
    await post(general, "@kit too", as("sam"));
    await post(general, "Thanks", as("kit"));
    expect((await request(app).get("/workspaces/pin/channels")).body[0]).toMatchObject({ unread: 3, mentions: 1 });
    // Posting reads everything before it.
    expect((await request(app).get("/workspaces/pin/channels").set(as("kit"))).body[0]).toMatchObject({ unread: 0, mentions: 0 });

    const last = (await messages(general)).at(-1);
    await request(app).put(`${general}/read`).send({ readThrough: last.id }).expect(204);
    await request(app).put(`${general}/read`).send({ readThrough: first.id }).expect(204);
    expect((await request(app).get("/workspaces/pin/channels")).body[0]).toMatchObject({ unread: 0, mentions: 0 });
  });

  it("lets the sender edit or delete their message, and an owner delete anyone's", async () => {
    const mine = (await post(general, "Typo hear", as("sam"))).body;
    expect((await request(app).put(`${general}/messages/${mine.id}`).set(as("kit")).send({ text: "Nope" })).status).toBe(403);
    const edited = await request(app).put(`${general}/messages/${mine.id}`).set(as("sam")).send({ text: "Typo here" });
    expect(edited.body).toMatchObject({ text: "Typo here", editedAt: expect.any(String) });
    expect((await request(app).delete(`${general}/messages/${mine.id}`).set(as("kit"))).status).toBe(403);
    await request(app).delete(`${general}/messages/${mine.id}`).expect(204);
    expect(await messages(general)).toMatchObject([{ id: mine.id, deleted: true, text: "" }]);
  });

  it("refuses empty and overlong messages", async () => {
    expect((await post(general, "  ")).status).toBe(400);
    expect((await post(general, "x".repeat(4_001))).status).toBe(400);
  });
});

describe("private chats", () => {
  async function start(userIds: string[], headers = {}) {
    return request(app).post("/workspaces/pin/private-chats").set(headers).send({ userIds });
  }

  it("are only for the people in them, and the same direct message opens again", async () => {
    const dm = (await start(["sam"])).body;
    expect(dm).toMatchObject({ workspaceId: "pin", memberIds: [ME, "sam"], unread: 0 });
    expect((await start(["sam"])).body.id).toBe(dm.id);
    expect((await start([ME], as("sam"))).body.id).toBe(dm.id);

    await post(`/private-chats/${dm.id}`, "Just us", as("sam"));
    expect(await messages(`/private-chats/${dm.id}`)).toMatchObject([{ text: "Just us" }]);
    expect((await request(app).get(`/private-chats/${dm.id}/messages`).set(as("kit"))).status).toBe(404);
    expect((await request(app).get("/workspaces/pin/private-chats")).body).toMatchObject([{ id: dm.id, unread: 1 }]);
    expect((await request(app).get("/workspaces/pin/private-chats").set(as("kit"))).body).toEqual([]);
    expect((await request(app).get(`/private-chats/${dm.id}/messages`).set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
  });

  it("are between people on the Workspace, viewers included", async () => {
    expect((await start(["stranger"])).status).toBe(400);
    expect((await start([])).status).toBe(400);
    const chat = (await start(["reader"])).body;
    expect((await post(`/private-chats/${chat.id}`, "Hello", as("reader"))).status).toBe(201);
  });

  it("take in more people, and the last one out deletes it", async () => {
    const chat = (await start(["sam"])).body;
    await request(app).post(`/private-chats/${chat.id}/people`).send({ userId: "kit" }).expect(200);
    expect(await messages(`/private-chats/${chat.id}`, as("kit"))).toEqual([]);
    expect((await request(app).post(`/private-chats/${chat.id}/people`).send({ userId: "stranger" })).status).toBe(400);

    for (const userId of [ME, "sam", "kit"]) await request(app).delete(`/private-chats/${chat.id}/people/me`).set(as(userId)).expect(204);
    expect(allItems().some((item) => item.pk === `PRIVATE_CHAT#${chat.id}` || item.sk === `PRIVATE_CHAT#${chat.id}`)).toBe(false);
  });

  it("are left when someone leaves the Workspace", async () => {
    const chat = (await start(["sam", "kit"])).body;
    await request(app).delete("/workspaces/pin/members/kit").expect(204);
    expect((await request(app).get(`/private-chats/${chat.id}/messages`).set(as("kit"))).status).toBe(404);
    expect((await request(app).get(`/private-chats/${chat.id}/messages`)).status).toBe(200);
  });

  it("go when the Workspace is deleted", async () => {
    const chat = (await start(["sam"])).body;
    await post(`/private-chats/${chat.id}`, "Bye");
    await request(app).delete("/workspaces/pin").expect(204);
    await request(app).get("/workspaces/pin/channels");
    expect(allItems().filter((item) => item.pk === `PRIVATE_CHAT#${chat.id}` || item.sk.startsWith("PRIVATE_CHAT#") || item.sk.startsWith("CHAT_READ#"))).toEqual([]);
  });
});

describe("@mentions", () => {
  const people = [
    { userId: "sam", email: "sam@example.com", displayName: "Sam Lee" },
    { userId: "kit", email: "kit@example.com", displayName: null },
  ];
  it("match a display name or the part of an email before the @, whole words only", () => {
    expect(mentionsIn("@Sam Lee and @kit, look", people)).toEqual(["sam", "kit"]);
    expect(mentionsIn("@sam, look", people)).toEqual(["sam"]);
    expect(mentionsIn("@kitty email kit@example.com", people)).toEqual([]);
  });
});

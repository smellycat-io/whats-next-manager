import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { spaceFrom } from "../lib/spaces";
import { spaceContext } from "../manager/context";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: async () => undefined }));
const account = vi.hoisted(() => ({ email: "sam@example.com", displayName: "Sam" as string | null, emailVerified: true }));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ ...account }) }));
vi.mock("../lib/mailer", () => ({ sendEmail: async () => true }));

/**
 * Workspace people limited to some desks (DESKS.md): a desk they aren't on
 * is hidden (its page, chats, reports and Documents folder), its tasks
 * aren't. Made-up sample data.
 */
const app = createApp();
const ME = TEST_USER_ID;
const SAM = "sam";
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const ALPHA = "/projects/alpha";
const at = "2026-12-01T00:00:00Z";
const doc = (id: string, fields: Record<string, unknown>) => ({ pk: "PROJECT#alpha", sk: `DRIVE#${id}`, type: "DRIVE_ITEM", createdAt: at, updatedAt: at, ...fields });
const desk = (pk: string, id: string, name: string) => ({ pk, sk: `DESK#${id}`, type: "DESK", name, covers: "", folderId: `${id}-folder`, createdBy: ME, createdAt: at, updatedAt: at });
const ids = (items: { id: string }[]) => items.map((item) => item.id).sort();

beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#org", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#org", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
    { pk: "WORKSPACE#org", sk: `MEMBER#${SAM}`, type: "MEMBER", role: "member", email: "sam@example.com", deskIds: ["trust"] },
    { pk: "WORKSPACE#org", sk: "PROJECT#alpha", type: "WORKSPACE_PROJECT", name: "Alpha" },
    { pk: "PROJECT#alpha", sk: "METADATA", type: "PROJECT", name: "Alpha", workspaceId: "org" },
    desk("WORKSPACE#org", "hiring", "Hiring"),
    desk("PROJECT#alpha", "trust", "Trust formation"),
    desk("PROJECT#alpha", "bank", "Banking"),
    { pk: "PROJECT#alpha", sk: "TASK#pick-bank", type: "TASK", name: "Pick a bank", projectId: "alpha", status: "Backlog", deskId: "bank" },
    doc("desks", { kind: "folder", name: "Desks", parentId: null }),
    doc("trust-folder", { kind: "folder", name: "Trust formation", parentId: "desks" }),
    doc("bank-folder", { kind: "folder", name: "Banking", parentId: "desks" }),
    doc("bank-report", { kind: "note", name: "Bank options", parentId: "bank-folder", body: "Sample", deskId: "bank" }),
    doc("bank-notes", { kind: "folder", name: "Notes", parentId: "bank-folder" }),
    doc("bank-scan", { kind: "note", name: "Scanned letter", parentId: "bank-notes", body: "Sample" }),
    doc("moved-report", { kind: "note", name: "Fees", parentId: null, body: "Sample", deskId: "bank" }),
    doc("plan", { kind: "note", name: "Plan", parentId: null, body: "Sample" }),
    { pk: "PROJECT#alpha", sk: "CHAT#bank-chat", type: "MANAGER_CHAT", title: "Bank fees", visibility: "public", startedBy: ME, deskId: "bank", lastMessageAt: at, createdAt: at },
  ]),
);

describe("a desk someone isn't on", () => {
  it("isn't listed or opened for them, but its tasks still show", async () => {
    expect(ids((await request(app).get(`${ALPHA}/desks`).set(as(SAM))).body)).toEqual(["trust"]);
    expect(ids((await request(app).get("/workspaces/org/desks").set(as(SAM))).body)).toEqual([]);
    expect(ids((await request(app).get(`${ALPHA}/desks`)).body)).toEqual(["bank", "trust"]);

    await request(app).post(`${ALPHA}/desks/bank/gaps/check`).set(as(SAM)).expect(404);
    await request(app).get(`${ALPHA}/chats?deskId=bank`).set(as(SAM)).expect(404);
    await request(app).post(`${ALPHA}/chats`).set(as(SAM)).send({ text: "Fees?", deskId: "bank" }).expect(404);
    await request(app).get(`${ALPHA}/chats/bank-chat/messages`).set(as(SAM)).expect(404);
    await request(app).get(`${ALPHA}/chats/bank-chat/messages`).expect(200);

    const tasks = (await request(app).get(`${ALPHA}/tasks`).set(as(SAM))).body as { id: string }[];
    expect(tasks.map((task) => task.id)).toContain("pick-bank");
  });

  it("hides its folder, what's in it, and its reports wherever they are, from Documents", async () => {
    expect(ids((await request(app).get(`${ALPHA}/drive`).set(as(SAM))).body)).toEqual(["desks", "plan", "trust-folder"]);
    expect((await request(app).get(`${ALPHA}/drive`)).body).toHaveLength(8);

    await request(app).get(`${ALPHA}/drive/bank-scan`).set(as(SAM)).expect(404);
    await request(app).get(`${ALPHA}/drive/moved-report`).set(as(SAM)).expect(404);
    await request(app).put(`${ALPHA}/drive/plan`).set(as(SAM)).send({ parentId: "bank-folder" }).expect(404);
    await request(app).post(`${ALPHA}/drive`).set(as(SAM)).send({ kind: "note", name: "Mine", parentId: "bank-notes" }).expect(404);
    // Deleting Desks would take the hidden desk's folder with it.
    await request(app).delete(`${ALPHA}/drive/desks`).set(as(SAM)).expect(409);
    expect(allItems().some((item) => item.sk === "DRIVE#bank-folder")).toBe(true);
  });

  it("is left out of what the manager reads, for anyone reading who isn't on it", async () => {
    const space = spaceFrom({ kind: "project", id: "alpha", ownerId: null });
    const forSam = await spaceContext(space, "2026-12-28", [SAM]);
    expect(forSam.text).not.toContain("Bank options");
    expect(forSam.text).not.toContain("Fees");
    expect(forSam.text).toContain("Plan");
    expect([...(forSam.hiddenDocuments ?? [])].sort()).toEqual(["bank-folder", "bank-notes", "bank-report", "bank-scan", "moved-report"]);

    // A chat everyone reads leaves it out too; my own doesn't.
    expect((await spaceContext(space, "2026-12-28", [ME, SAM])).text).not.toContain("Bank options");
    expect((await spaceContext(space, "2026-12-28", [ME])).text).toContain("Bank options");
  });

  it("is hidden when it's added after they were limited", async () => {
    await request(app).post(`${ALPHA}/desks`).send({ name: "Insurance" }).expect(201);
    expect((await request(app).get(`${ALPHA}/desks`).set(as(SAM))).body.map((item: { name: string }) => item.name)).toEqual(["Trust formation"]);
  });
});

describe("choosing someone's desks", () => {
  it("adds desks to their list, gives them all again, and refuses desks outside the Workspace or owners", async () => {
    const changed = await request(app).put(`/workspaces/org/members/${SAM}/desks`).send({ deskIds: ["trust", "bank", "hiring"] }).expect(200);
    expect(changed.body.deskIds.sort()).toEqual(["bank", "hiring", "trust"]);
    expect(ids((await request(app).get(`${ALPHA}/desks`).set(as(SAM))).body)).toEqual(["bank", "trust"]);
    expect(ids((await request(app).get("/workspaces/org/desks").set(as(SAM))).body)).toEqual(["hiring"]);

    await request(app).put(`/workspaces/org/members/${SAM}/desks`).send({ deskIds: ["elsewhere"] }).expect(400);
    await request(app).put(`/workspaces/org/members/${ME}/desks`).send({ deskIds: ["trust"] }).expect(400);
    await request(app).put(`/workspaces/org/members/${SAM}/desks`).set(as(SAM)).send({ deskIds: null }).expect(403);

    const all = await request(app).put(`/workspaces/org/members/${SAM}/desks`).send({ deskIds: null }).expect(200);
    expect(all.body.deskIds).toBeNull();
  });

  it("limits an invitee to the desks the invite names", async () => {
    resetTable(allItems().filter((item) => item.sk !== `MEMBER#${SAM}`));
    const invite = await request(app).post("/workspaces/org/members/invites").send({ email: "sam@example.com", role: "member", deskIds: ["bank", "gone"] });
    expect(invite.status).toBe(400);
    await request(app).post("/workspaces/org/members/invites").send({ email: "sam@example.com", role: "member", deskIds: ["bank"] }).expect(201);
    await request(app).post("/invites/claim").set(as(SAM)).expect(200);
    expect(allItems().find((item) => item.sk === `MEMBER#${SAM}`)).toMatchObject({ deskIds: ["bank"] });
    expect(ids((await request(app).get(`${ALPHA}/desks`).set(as(SAM))).body)).toEqual(["bank"]);
    await request(app).post(`${ALPHA}/members/invites`).send({ email: "lee@example.com", role: "member", deskIds: ["bank"] }).expect(400);
  });
});

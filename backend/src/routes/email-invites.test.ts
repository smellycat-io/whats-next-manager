import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
const account = vi.hoisted(() => ({ email: "owner@example.com", displayName: "Elise" as string | null, emailVerified: true }));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ ...account }) }));
const sent = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../lib/mailer", () => ({ sendEmail: sent }));

/** Inviting people by email, and their joining when they sign in — COLLABORATION.md, Joining. */
const app = createApp();

const OWNER = TEST_USER_ID;
const CURT = "curt";
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const workspace = "WORKSPACE#pmi";

beforeEach(() => {
  Object.assign(account, { email: "owner@example.com", displayName: "Elise", emailVerified: true });
  sent.mockClear();
  sent.mockResolvedValue(true);
  process.env.WEB_ORIGIN = "https://whatsnext.example";
  resetTable([
    { pk: workspace, sk: "METADATA", type: "WORKSPACE", name: "PMI" },
    { pk: workspace, sk: `MEMBER#${OWNER}`, role: "owner", email: "owner@example.com" },
    { pk: workspace, sk: "MEMBER#sam", role: "member", email: "Sam@example.com" },
  ]);
});

const invite = (body: object, userId = OWNER) => request(app).post("/workspaces/pmi/members/invites").set(as(userId)).send(body);

describe("inviting by email", () => {
  it("keeps the invite and emails it", async () => {
    const response = await invite({ email: " Curt@Example.com ", role: "member" });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ email: "curt@example.com", role: "member", invitedBy: OWNER, emailed: true });
    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ to: "curt@example.com", subject: "Elise added you to PMI on What's Next", text: expect.stringContaining("https://whatsnext.example") }),
    );
    expect(allItems().find((item) => item.pk === "INVITED_EMAIL#curt@example.com")).toMatchObject({ sk: "workspace#pmi", role: "member" });
    expect((await request(app).get("/workspaces/pmi/members/invites")).body).toEqual([expect.objectContaining({ email: "curt@example.com" })]);
  });

  it("keeps the invite when the email can't be sent", async () => {
    sent.mockResolvedValueOnce(false);
    expect((await invite({ email: "curt@example.com", role: "viewer" })).body).toMatchObject({ emailed: false });
    expect(allItems().some((item) => item.pk === "INVITED_EMAIL#curt@example.com")).toBe(true);
  });

  it("refuses bad emails, people already on it, and non-owners", async () => {
    expect((await invite({ email: "nope", role: "member" })).status).toBe(400);
    expect((await invite({ email: "sam@example.com", role: "member" })).status).toBe(409);
    expect((await invite({ email: "curt@example.com", role: "member" }, "sam")).status).toBe(403);
    expect(sent).not.toHaveBeenCalled();
  });

  it("can be withdrawn", async () => {
    await invite({ email: "curt@example.com", role: "member" });
    await request(app).delete("/workspaces/pmi/members/invites/curt%40example.com").expect(204);
    expect(allItems().some((item) => item.sk.startsWith("EMAIL_INVITE#") || item.pk.startsWith("INVITED_EMAIL#"))).toBe(false);
    expect((await request(app).delete("/workspaces/pmi/members/invites/curt%40example.com")).status).toBe(404);
  });
});

describe("signing in with an invited email", () => {
  it("joins what it was invited to, once", async () => {
    await invite({ email: "curt@example.com", role: "member" });
    Object.assign(account, { email: "Curt@example.com", displayName: "Curt" });
    const claimed = await request(app).post("/invites/claim").set(as(CURT));
    expect(claimed.body).toEqual([{ kind: "workspace", id: "pmi", name: "PMI", role: "member" }]);
    expect(allItems().find((item) => item.pk === workspace && item.sk === `MEMBER#${CURT}`)).toMatchObject({ role: "member", email: "Curt@example.com", joinedVia: "email" });
    expect(allItems().find((item) => item.pk === `USER#${CURT}` && item.sk === "WORKSPACE_MEMBERSHIP#pmi")).toBeDefined();
    expect((await request(app).get("/workspaces/pmi/members/invites")).body).toEqual([]);
    expect((await request(app).post("/invites/claim").set(as(CURT))).body).toEqual([]);
  });

  it("waits until the email is verified", async () => {
    await invite({ email: "curt@example.com", role: "member" });
    Object.assign(account, { email: "curt@example.com", emailVerified: false });
    expect((await request(app).post("/invites/claim").set(as(CURT))).body).toEqual([]);
    expect(allItems().some((item) => item.pk === "INVITED_EMAIL#curt@example.com")).toBe(true);
  });
});

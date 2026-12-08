import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "newcomer@example.com", displayName: null }),
}));

/** Invite links to a shared Project and joining through them — see COLLABORATION.md, Joining. */
const app = createApp();

const OWNER = TEST_USER_ID;
const MEMBER = "member-user";
const NEWCOMER = "newcomer";
const PROJECT = "proj";
const projectKey = `PROJECT#${PROJECT}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const find = (pk: string, sk: string) => allItems().find((item) => item.pk === pk && item.sk === sk);

beforeEach(() =>
  resetTable([
    { pk: projectKey, sk: "METADATA", type: "PROJECT", name: "MAF launch", backupAssigneeUserId: OWNER },
    { pk: projectKey, sk: `MEMBER#${OWNER}`, role: "owner" },
    { pk: projectKey, sk: `MEMBER#${MEMBER}`, role: "member" },
    { pk: projectKey, sk: "INVITE_LINK#live", role: "member", createdBy: OWNER },
    { pk: projectKey, sk: "INVITE_LINK#old", role: "viewer", createdBy: OWNER, expiresAt: "2020-01-01T00:00:00.000Z" },
  ]),
);

const token = (linkId: string) => `project:${PROJECT}:${linkId}`;

describe("managing invite links", () => {
  it("lets an owner create a link, with a token naming the Project", async () => {
    const response = await request(app).post(`/projects/${PROJECT}/invite-links`).send({ role: "viewer", expiresAt: "2099-01-01T00:00:00Z" });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ role: "viewer", createdBy: OWNER, expiresAt: "2099-01-01T00:00:00Z", expired: false });
    expect(response.body.token).toBe(token(response.body.id));
  });

  it("never makes an owner link, nor one that has already expired", async () => {
    expect((await request(app).post(`/projects/${PROJECT}/invite-links`).send({ role: "owner" })).status).toBe(400);
    const past = await request(app).post(`/projects/${PROJECT}/invite-links`).send({ role: "member", expiresAt: "2020-01-01T00:00:00Z" });
    expect(past.status).toBe(400);
    expect(past.body.message).toBe("expiresAt must be in the future");
  });

  it("lists links, marking expired ones, for owners only", async () => {
    const response = await request(app).get(`/projects/${PROJECT}/invite-links`);
    expect(response.body.map((link: { id: string; expired: boolean }) => [link.id, link.expired])).toEqual([
      ["live", false],
      ["old", true],
    ]);
    expect((await request(app).get(`/projects/${PROJECT}/invite-links`).set(as(MEMBER))).status).toBe(403);
  });

  it("revokes a link by deleting it", async () => {
    expect((await request(app).delete(`/projects/${PROJECT}/invite-links/live`)).status).toBe(204);
    expect(find(projectKey, "INVITE_LINK#live")).toBeUndefined();
    expect((await request(app).delete(`/projects/${PROJECT}/invite-links/live`)).status).toBe(404);
  });
});

describe("joining through a link", () => {
  it("previews what the link joins before accepting", async () => {
    const response = await request(app).post("/invites/preview").set(as(NEWCOMER)).send({ token: token("live") });
    expect(response.body).toEqual({ kind: "project", name: "MAF launch", role: "member", currentRole: null });
  });

  it("puts the newcomer on the Project with the link's role", async () => {
    const response = await request(app).post("/invites/accept").set(as(NEWCOMER)).send({ token: token("live") });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ kind: "project", project: { id: PROJECT, name: "MAF launch", shared: true, role: "member" } });
    expect(find(projectKey, `MEMBER#${NEWCOMER}`)).toMatchObject({ role: "member", email: "newcomer@example.com", joinedVia: "link" });
    expect(find(`USER#${NEWCOMER}`, `PROJECT_MEMBERSHIP#${PROJECT}`)).toBeDefined();
  });

  it("leaves someone already on the Project in their role", async () => {
    const response = await request(app).post("/invites/accept").send({ token: token("live") });
    expect(response.body.project.role).toBe("owner");
    expect(find(projectKey, `MEMBER#${OWNER}`)?.role).toBe("owner");
  });

  it("refuses an expired link with 410, and unknown or malformed ones with 404", async () => {
    const expired = await request(app).post("/invites/accept").set(as(NEWCOMER)).send({ token: token("old") });
    expect(expired.status).toBe(410);
    expect(expired.body.message).toBe("This invite link has expired");
    for (const bad of [token("nope"), "project:proj", "workspace:proj:live", 42, undefined]) {
      expect((await request(app).post("/invites/accept").set(as(NEWCOMER)).send({ token: bad })).status).toBe(404);
    }
    expect(find(projectKey, `MEMBER#${NEWCOMER}`)).toBeUndefined();
  });

  it("stops working once revoked, without removing who already joined", async () => {
    await request(app).post("/invites/accept").set(as(NEWCOMER)).send({ token: token("live") });
    await request(app).delete(`/projects/${PROJECT}/invite-links/live`);
    expect((await request(app).post("/invites/accept").set(as("someone-else")).send({ token: token("live") })).status).toBe(404);
    expect(find(projectKey, `MEMBER#${NEWCOMER}`)).toBeDefined();
  });

  it("refuses an agent acting for a user", async () => {
    const response = await request(app).post("/invites/accept").set(TEST_ACTOR_HEADER, "agent").send({ token: token("live") });
    expect(response.status).toBe(403);
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/**
 * Asking to join a Project or desk (PERMISSIONS.md, Profiles): someone
 * limited out of one marked "anyone can ask" sees it and asks; an owner or
 * Manager approves or declines. Made-up sample data.
 */
const app = createApp();
const ME = TEST_USER_ID;
const SAM = "sam";
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const at = "2026-12-01T00:00:00Z";
const desk = (pk: string, id: string, name: string, joinable = false) => ({ pk, sk: `DESK#${id}`, type: "DESK", name, covers: "", folderId: null, joinable, createdBy: ME, createdAt: at, updatedAt: at });
const project = (id: string, name: string, joinable = false) => [
  { pk: "WORKSPACE#org", sk: `PROJECT#${id}`, type: "WORKSPACE_PROJECT", name },
  { pk: `PROJECT#${id}`, sk: "METADATA", type: "PROJECT", name, workspaceId: "org", joinable },
];
const names = (targets: { name: string }[]) => targets.map((target) => target.name);

beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#org", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#org", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
    { pk: "WORKSPACE#org", sk: `MEMBER#${SAM}`, type: "MEMBER", role: "staff", email: "sam@example.com", displayName: "Sam", projectIds: ["alpha"], deskIds: ["trust"] },
    { pk: "WORKSPACE#org", sk: "MEMBER#viewer", type: "MEMBER", role: "viewer", email: "vi@example.com" },
    ...project("alpha", "Alpha"),
    ...project("beta", "Beta", true),
    ...project("gamma", "Gamma"),
    desk("PROJECT#alpha", "trust", "Trust formation"),
    desk("PROJECT#alpha", "bank", "Banking", true),
    desk("PROJECT#alpha", "audit", "Audit"),
    desk("PROJECT#beta", "gala", "Gala", true),
  ]),
);

const me = (userId = SAM) => request(app).get("/workspaces/org/me").set(as(userId));
const ask = (kind: string, id: string, userId = SAM) => request(app).post("/workspaces/org/access-requests").set(as(userId)).send({ kind, id });

describe("someone's access on a Workspace", () => {
  it("shows their role, limits, and only the marked Projects and desks they're kept out of", async () => {
    const { body } = await me().expect(200);
    expect(body).toMatchObject({ role: "staff", projectIds: ["alpha"], deskIds: ["trust"], requested: [] });
    // Gala is marked but sits in Beta, which Sam doesn't reach yet; Audit and Gamma aren't marked.
    expect(body.joinable).toEqual([
      { kind: "project", id: "beta", name: "Beta", spaceName: "Sample org" },
      { kind: "desk", id: "bank", name: "Banking", spaceName: "Alpha" },
    ]);
    expect((await me(ME).expect(200)).body).toMatchObject({ role: "owner", projectIds: null, deskIds: null, joinable: [] });
  });
});

describe("asking to join", () => {
  it("is approved by an owner, which adds it to the person's list", async () => {
    const { body } = await ask("project", "beta").expect(201);
    expect(names(body.requested)).toEqual(["Beta"]);
    await ask("project", "beta").expect(409);
    const { body: requests } = await request(app).get("/workspaces/org/access-requests").expect(200);
    expect(requests).toMatchObject([{ userId: SAM, name: "Sam", target: { kind: "project", id: "beta" } }]);

    await request(app).post("/workspaces/org/access-requests/approve").send({ userId: SAM, kind: "project", id: "beta" }).expect(204);
    expect(allItems().find((item) => item.sk === `MEMBER#${SAM}`)?.projectIds).toEqual(["alpha", "beta"]);
    expect((await request(app).get("/workspaces/org/access-requests")).body).toEqual([]);
    // With Beta, its marked Gala desk can be asked for.
    expect(names((await me()).body.joinable)).toEqual(["Banking", "Gala"]);
  });

  it("is declined without changing anything", async () => {
    await ask("desk", "bank").expect(201);
    await request(app).post("/workspaces/org/access-requests/decline").send({ userId: SAM, kind: "desk", id: "bank" }).expect(204);
    expect(allItems().find((item) => item.sk === `MEMBER#${SAM}`)?.deskIds).toEqual(["trust"]);
    expect(names((await me()).body.joinable)).toEqual(["Beta", "Banking"]);
  });

  it("can't ask for what isn't marked or what they're already on", async () => {
    await ask("project", "gamma").expect(404);
    await ask("desk", "audit").expect(404);
    await ask("desk", "trust").expect(404);
    await ask("project", "beta", ME).expect(404);
    await ask("space", "beta").expect(400);
  });

  it("is decided only by those who manage people", async () => {
    await ask("project", "beta").expect(201);
    await request(app).get("/workspaces/org/access-requests").set(as("viewer")).expect(403);
    await request(app).post("/workspaces/org/access-requests/approve").set(as(SAM)).send({ userId: SAM, kind: "project", id: "beta" }).expect(403);
  });
});

describe("marking a Project or desk joinable", () => {
  it("is one of a Project's settings, for its owners", async () => {
    await request(app).put("/projects/gamma").send({ joinable: true }).expect(200);
    expect(allItems().find((item) => item.pk === "PROJECT#gamma" && item.sk === "METADATA")?.joinable).toBe(true);
    expect(names((await me()).body.joinable)).toEqual(["Beta", "Gamma", "Banking"]);
    await request(app).put("/projects/gamma").send({ joinable: 1 }).expect(400);
  });

  it("is part of a desk's settings", async () => {
    const { body } = await request(app).put("/projects/alpha/desks/audit").send({ joinable: true }).expect(200);
    expect(body.joinable).toBe(true);
    await request(app).put("/projects/alpha/desks/audit").send({ joinable: "yes" }).expect(400);
  });
});

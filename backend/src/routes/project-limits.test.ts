import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";
import { spaceContext } from "../manager/context";
import { spaceFrom } from "../lib/spaces";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
const account = vi.hoisted(() => ({ email: "agent@example.com", displayName: "Sample Agent" as string | null, emailVerified: true }));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ ...account }) }));
vi.mock("../lib/mailer", () => ({ sendEmail: async () => true }));

/** Workspace people limited to some of its Projects (COLLABORATION.md), with made-up sample data. */
const app = createApp();
const ME = TEST_USER_ID;
const AGENT = "agent";
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const names = (projects: { name: string }[]) => projects.map((project) => project.name).sort();

beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#org", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#org", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
    ...["alpha", "beta"].flatMap((id) => [
      { pk: "WORKSPACE#org", sk: `PROJECT#${id}`, type: "WORKSPACE_PROJECT", name: id === "alpha" ? "Alpha" : "Beta" },
      { pk: `PROJECT#${id}`, sk: "METADATA", type: "PROJECT", name: id === "alpha" ? "Alpha" : "Beta", workspaceId: "org" },
      { pk: `PROJECT#${id}`, sk: `TASK#${id}-task`, type: "TASK", name: `${id} task`, projectId: id },
      { pk: `PROJECT#${id}`, sk: `BUDGET_LINE#${id}-line`, type: "BUDGET_LINE", kind: "expense", category: "Venue", budgeted: id === "alpha" ? 100 : 900, actual: null, position: 1 },
    ]),
  ]),
);

/** Invites the agent to only Alpha, as Finance, and has them sign in. */
async function inviteToAlphaOnly() {
  await request(app).post("/workspaces/org/members/invites").send({ email: "agent@example.com", role: "finance", projectIds: ["alpha"] }).expect(201);
  await request(app).post("/invites/claim").set(as(AGENT)).expect(200);
}

describe("limiting someone to some Projects", () => {
  it("gives an invitee only the Projects picked, everywhere they look", async () => {
    await inviteToAlphaOnly();
    expect(allItems().find((item) => item.sk === `MEMBER#${AGENT}`)).toMatchObject({ role: "finance", projectIds: ["alpha"] });

    expect(names((await request(app).get("/projects").set(as(AGENT))).body)).toEqual(["Alpha"]);
    expect(names((await request(app).get("/workspaces/org/projects").set(as(AGENT))).body)).toEqual(["Alpha"]);
    // As if it weren't there.
    await request(app).get("/projects/beta/tasks").set(as(AGENT)).expect(404);
    await request(app).get("/projects/alpha/tasks").set(as(AGENT)).expect(200);

    // The Workspace's budget adds up only Alpha for them, and both for me.
    expect((await request(app).get("/workspaces/org/budget").set(as(AGENT))).body.total.expense.budgeted).toBe(100);
    expect((await request(app).get("/workspaces/org/budget")).body.total.expense.budgeted).toBe(1000);

    // Beta's people don't list them.
    const betaPeople = (await request(app).get("/projects/beta/members")).body as { userId: string }[];
    expect(betaPeople.map((person) => person.userId)).not.toContain(AGENT);
  });

  it("keeps a Project added later hidden until it's added to their list, or given back all", async () => {
    await inviteToAlphaOnly();
    const { body: gamma } = await request(app).post("/projects").send({ name: "Gamma", workspaceId: "org" }).expect(201);
    expect(names((await request(app).get("/projects").set(as(AGENT))).body)).toEqual(["Alpha"]);

    const { body: limited } = await request(app).put(`/workspaces/org/members/${AGENT}/projects`).send({ projectIds: ["alpha", gamma.id] }).expect(200);
    expect(limited.projectIds).toEqual(["alpha", gamma.id]);
    expect(names((await request(app).get("/projects").set(as(AGENT))).body)).toEqual(["Alpha", "Gamma"]);

    await request(app).put(`/workspaces/org/members/${AGENT}/projects`).send({ projectIds: null }).expect(200);
    expect(names((await request(app).get("/projects").set(as(AGENT))).body)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("lets a role of their own on a Project reach it", async () => {
    await inviteToAlphaOnly();
    await request(app).put(`/projects/beta/members/${AGENT}`).send({ role: "viewer" }).expect(200);
    expect(names((await request(app).get("/projects").set(as(AGENT))).body)).toEqual(["Alpha", "Beta"]);
  });

  it("hides deadline links to Projects they don't reach", async () => {
    await inviteToAlphaOnly();
    const { body: deadline } = await request(app).post("/workspaces/org/deadlines").send({ name: "Sample review", date: "2027-02-01" }).expect(201);
    await request(app).put(`/workspaces/org/deadlines/${deadline.id}/links/alpha-task`).expect(200);
    await request(app).put(`/workspaces/org/deadlines/${deadline.id}/links/beta-task`).expect(200);
    const [seen] = (await request(app).get("/workspaces/org/deadlines").set(as(AGENT))).body;
    expect(seen.links.map((link: { taskId: string }) => link.taskId)).toEqual(["alpha-task"]);
  });

  it("gives the manager only what everyone reading can see", async () => {
    await inviteToAlphaOnly();
    const space = spaceFrom({ kind: "workspace", id: "org", ownerId: null });
    expect(names((await spaceContext(space, "2026-12-18", [ME])).projects)).toEqual(["Alpha", "Beta"]);
    const shared = await spaceContext(space, "2026-12-18", [ME, AGENT]);
    expect(names(shared.projects)).toEqual(["Alpha"]);
    expect(shared.text).toContain("alpha task");
    expect(shared.text).not.toContain("beta task");
  });

  it("refuses limiting an owner, or naming Projects outside the Workspace", async () => {
    await request(app).put(`/workspaces/org/members/${ME}/projects`).send({ projectIds: ["alpha"] }).expect(400);
    await request(app).post("/workspaces/org/members/invites").send({ email: "x@example.com", role: "owner", projectIds: ["alpha"] }).expect(400);
    await request(app).post("/workspaces/org/members/invites").send({ email: "x@example.com", role: "staff", projectIds: ["elsewhere"] }).expect(400);
    await request(app).post("/projects/alpha/members/invites").send({ email: "x@example.com", role: "staff", projectIds: ["alpha"] }).expect(400);
  });

  it("is only for people who manage the Workspace's people", async () => {
    await inviteToAlphaOnly();
    await request(app).put(`/workspaces/org/members/${AGENT}/projects`).set(as(AGENT)).send({ projectIds: ["alpha", "beta"] }).expect(403);
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { TableItem } from "../db/client";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "someone@example.com", displayName: null }),
}));

/** Workspaces and their Projects — see COLLABORATION.md. */
const app = createApp();

const OWNER = TEST_USER_ID;
const COLLEAGUE = "colleague";
const READER = "reader";
const CLIENT = "client-contact";
const OUTSIDER = "outsider";
const WS = "pin";
const PROJECT = "maf";
const wsKey = `WORKSPACE#${WS}`;
const projectKey = `PROJECT#${PROJECT}`;

const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const find = (pk: string, sk: string) => allItems().find((item) => item.pk === pk && item.sk === sk);
const member = (pk: string, userId: string, role: string): TableItem => ({ pk, sk: `MEMBER#${userId}`, type: "MEMBER", role, email: `${userId}@example.com` });
const lookup = (userId: string, kind: "WORKSPACE" | "PROJECT", id: string): TableItem => ({ pk: `USER#${userId}`, sk: `${kind}_MEMBERSHIP#${id}`, type: `${kind}_MEMBERSHIP` });

/**
 * PIN: a Workspace with an owner, a member and a viewer. MAF: a Project in
 * it, which the owner started and which also has a client contact on it
 * directly from outside PIN.
 */
function seed(extra: TableItem[] = []) {
  resetTable([
    { pk: wsKey, sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    member(wsKey, OWNER, "owner"),
    member(wsKey, COLLEAGUE, "member"),
    member(wsKey, READER, "viewer"),
    lookup(OWNER, "WORKSPACE", WS),
    lookup(COLLEAGUE, "WORKSPACE", WS),
    lookup(READER, "WORKSPACE", WS),
    { pk: wsKey, sk: `PROJECT#${PROJECT}`, type: "WORKSPACE_PROJECT", name: "MAF" },
    { pk: projectKey, sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: WS, backupAssigneeUserId: OWNER },
    member(projectKey, OWNER, "owner"),
    member(projectKey, CLIENT, "member"),
    lookup(OWNER, "PROJECT", PROJECT),
    lookup(CLIENT, "PROJECT", PROJECT),
    ...extra,
  ]);
}

beforeEach(() => seed());

describe("Workspaces", () => {
  it("makes the creator its owner and lists it for them", async () => {
    resetTable([]);
    const created = await request(app).post("/workspaces").send({ name: " PIN " });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: "PIN", role: "owner" });
    expect((await request(app).get("/workspaces")).body).toEqual([created.body]);
  });

  it("lists a Workspace's Projects to its people, and to no one else", async () => {
    expect((await request(app).get(`/workspaces/${WS}/projects`).set(as(READER))).body).toEqual([{ id: PROJECT, name: "MAF" }]);
    expect((await request(app).get(`/workspaces/${WS}/projects`).set(as(CLIENT))).status).toBe(404);
  });

  it("lets only owners rename it, and keeps at least one owner", async () => {
    expect((await request(app).put(`/workspaces/${WS}`).set(as(COLLEAGUE)).send({ name: "x" })).status).toBe(403);
    expect((await request(app).put(`/workspaces/${WS}`).send({ name: "PIN Co" })).body).toMatchObject({ name: "PIN Co" });
    const demoted = await request(app).put(`/workspaces/${WS}/members/${OWNER}`).send({ role: "member" });
    expect(demoted.status).toBe(409);
    expect(demoted.body.message).toBe("A Workspace needs at least one owner");
  });

  it("is deleted only once it has no Projects", async () => {
    const refused = await request(app).delete(`/workspaces/${WS}`);
    expect(refused.status).toBe(409);
    expect((await request(app).delete(`/projects/${PROJECT}`)).status).toBe(204);
    expect(find(wsKey, `PROJECT#${PROJECT}`)).toBeUndefined();

    expect((await request(app).delete(`/workspaces/${WS}`)).status).toBe(204);
    expect(allItems()).toEqual([]);
  });

  it("is out of reach for an agent acting for a user", async () => {
    expect((await request(app).get("/workspaces").set(TEST_ACTOR_HEADER, "agent")).body).toEqual([]);
    expect((await request(app).get(`/workspaces/${WS}/projects`).set(TEST_ACTOR_HEADER, "agent")).status).toBe(404);
    expect((await request(app).post("/workspaces").set(TEST_ACTOR_HEADER, "agent").send({ name: "x" })).status).toBe(403);
  });
});

describe("Projects in a Workspace", () => {
  it("can be created by the Workspace's members, not its viewers or outsiders", async () => {
    const created = await request(app).post("/projects").set(as(COLLEAGUE)).send({ name: "Launch", workspaceId: WS });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: "Launch", shared: true, role: "owner", workspaceId: WS });
    expect(find(wsKey, `PROJECT#${created.body.id}`)).toMatchObject({ name: "Launch" });

    expect((await request(app).post("/projects").set(as(READER)).send({ name: "x", workspaceId: WS })).status).toBe(403);
    expect((await request(app).post("/projects").set(as(OUTSIDER)).send({ name: "x", workspaceId: WS })).status).toBe(404);
  });

  it("reach every Workspace member with their Workspace role", async () => {
    const listed = (await request(app).get("/projects").set(as(COLLEAGUE))).body;
    expect(listed).toEqual([expect.objectContaining({ id: PROJECT, shared: true, role: "staff", workspaceId: WS, areaIds: [] })]);
    expect((await request(app).post(`/projects/${PROJECT}/tasks`).set(as(COLLEAGUE)).send({ name: "Brief" })).status).toBe(201);
    expect((await request(app).post(`/projects/${PROJECT}/tasks`).set(as(READER)).send({ name: "x" })).status).toBe(403);
    expect((await request(app).get(`/projects/${PROJECT}/tasks`).set(as(OUTSIDER))).status).toBe(404);
  });

  it("give someone their Project role over their Workspace role, higher or lower (PERMISSIONS.md)", async () => {
    // The reader is a Workspace viewer, made Staff on the Project itself.
    seed([member(projectKey, READER, "staff"), lookup(READER, "PROJECT", PROJECT)]);
    expect((await request(app).post(`/projects/${PROJECT}/tasks`).set(as(READER)).send({ name: "x" })).status).toBe(201);

    // The colleague is Workspace Staff; the Project's owner gives them less there, then none.
    await request(app).put(`/projects/${PROJECT}/members/${COLLEAGUE}`).set(as(OWNER)).send({ role: "viewer" }).expect(200);
    expect((await request(app).post(`/projects/${PROJECT}/tasks`).set(as(COLLEAGUE)).send({ name: "x" })).status).toBe(403);
    await request(app).put(`/projects/${PROJECT}/members/${COLLEAGUE}`).set(as(OWNER)).send({ role: "none" }).expect(200);
    expect((await request(app).get(`/projects/${PROJECT}/tasks`).set(as(COLLEAGUE))).status).toBe(404);
    expect((await request(app).get(`/workspaces/${WS}/projects`).set(as(COLLEAGUE))).body).toEqual([]);
    // Taking their Project role away puts them back on their Workspace role.
    await request(app).delete(`/projects/${PROJECT}/members/${COLLEAGUE}`).set(as(OWNER)).expect(204);
    expect((await request(app).post(`/projects/${PROJECT}/tasks`).set(as(COLLEAGUE)).send({ name: "y" })).status).toBe(201);
  });

  it("list their Workspace's people with the Project's own, who can all be assigned", async () => {
    const people = (await request(app).get(`/projects/${PROJECT}/members`).set(as(CLIENT))).body;
    expect(people.map((p: { userId: string; via: string }) => [p.userId, p.via])).toEqual([
      [CLIENT, "project"],
      [OWNER, "project"],
      [COLLEAGUE, "workspace"],
      [READER, "workspace"],
    ]);
    const assigned = await request(app).post(`/projects/${PROJECT}/tasks`).set(as(CLIENT)).send({ name: "x", assignedToUserId: COLLEAGUE });
    expect(assigned.status).toBe(201);
  });

  it("can't be filed under an Area, and show their tasks in My tasks (AREAS.md, Filing)", async () => {
    seed([{ pk: projectKey, sk: "TASK#urgent", name: "urgent", projectId: PROJECT, importance: 1 }, { pk: `USER#${COLLEAGUE}`, sk: "AREA#work", type: "AREA", name: "Work", kind: "work" }]);
    const refused = await request(app).put(`/projects/${PROJECT}`).set(as(COLLEAGUE)).send({ areaIds: ["work"] });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe("A Project in a Workspace can't be filed under an Area: it's listed under its Workspace");
    expect((await request(app).put(`/projects/${PROJECT}`).set(as(COLLEAGUE)).send({ areaIds: [] })).body).toMatchObject({ areaIds: [], role: "staff" });
    const created = await request(app).post("/projects").set(as(COLLEAGUE)).send({ name: "New", workspaceId: WS, areaIds: ["work"] });
    expect(created.status).toBe(400);
    const mine = await request(app).get("/tasks/mine?today=2026-12-07").set(as(COLLEAGUE));
    expect(mine.body.map((t: { name: string }) => t.name)).toEqual(["urgent"]);
  });

  it("ignore an Area filing saved before", async () => {
    seed([{ pk: `USER#${COLLEAGUE}`, sk: "AREA#work", type: "AREA", name: "Work", kind: "work" }, { ...lookup(COLLEAGUE, "PROJECT", PROJECT), areaIds: ["work"] }]);
    const projects = (await request(app).get("/projects").set(as(COLLEAGUE))).body;
    expect(projects.find((p: { id: string }) => p.id === PROJECT)).toMatchObject({ workspaceId: WS, areaIds: [] });
  });

  it("refuse more than one Area, or an Area the person doesn't have", async () => {
    seed([{ pk: `USER#${COLLEAGUE}`, sk: "AREA#work", type: "AREA", name: "Work", kind: "work" }, { pk: `USER#${COLLEAGUE}`, sk: "AREA#home", type: "AREA", name: "Home", kind: "life" }]);
    expect((await request(app).put(`/projects/${PROJECT}`).set(as(COLLEAGUE)).send({ areaIds: ["work", "home"] })).status).toBe(400);
    expect((await request(app).put(`/projects/${PROJECT}`).set(as(COLLEAGUE)).send({ areaIds: ["someone-elses"] })).status).toBe(400);
  });

  it("keep their Workspace listing's name in step", async () => {
    await request(app).put(`/projects/${PROJECT}`).send({ name: "MAF 2027" });
    expect(find(wsKey, `PROJECT#${PROJECT}`)?.name).toBe("MAF 2027");
  });

  it("can be moved in by their owner, if they're in no Workspace yet", async () => {
    seed([
      { pk: "PROJECT#solo", sk: "METADATA", type: "PROJECT", name: "Solo" },
      member("PROJECT#solo", COLLEAGUE, "owner"),
      member("PROJECT#solo", OUTSIDER, "member"),
      { ...lookup(COLLEAGUE, "PROJECT", "solo"), areaIds: ["legal"] },
      { pk: `USER#${COLLEAGUE}`, sk: "AREA#legal", type: "AREA", name: "Legal", kind: "life" },
    ]);
    // Only the Project's owner, and only as a member of the Workspace.
    expect((await request(app).post("/projects/solo/workspace").set(as(OUTSIDER)).send({ workspaceId: WS })).status).toBe(403);
    const moved = await request(app).post("/projects/solo/workspace").set(as(COLLEAGUE)).send({ workspaceId: WS });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ workspaceId: WS, areaIds: [] });
    // It leaves the Area it was filed under.
    expect(find(`USER#${COLLEAGUE}`, "PROJECT_MEMBERSHIP#solo")?.areaIds).toEqual([]);
    expect(find(wsKey, "PROJECT#solo")?.name).toBe("Solo");
    // The Workspace's people reach it now.
    expect((await request(app).get("/projects/solo/tasks").set(as(READER))).status).toBe(200);
    expect((await request(app).post("/projects/maf/workspace").set(as(OWNER)).send({ workspaceId: WS })).status).toBe(409);
  });

  it("can't be made personal", async () => {
    resetTable(allItems().filter((item) => item.sk !== `MEMBER#${CLIENT}`));
    const response = await request(app).post(`/projects/${PROJECT}/unshare`);
    expect(response.status).toBe(409);
    expect(response.body.message).toBe("A Workspace's Project can't be made personal");
  });
});

describe("leaving a Workspace", () => {
  it("hands off its Projects' tasks and drops the leaver's private Areas for them", async () => {
    seed([
      { pk: projectKey, sk: "TASK#theirs", name: "theirs", projectId: PROJECT, assignedToUserId: COLLEAGUE },
      { ...lookup(COLLEAGUE, "PROJECT", PROJECT), areaIds: ["work"] },
    ]);
    expect((await request(app).delete(`/workspaces/${WS}/members/${COLLEAGUE}`).set(as(COLLEAGUE))).status).toBe(204);

    expect(find(projectKey, "TASK#theirs")?.assignedToUserId).toBe(OWNER);
    expect(find(`USER#${COLLEAGUE}`, `WORKSPACE_MEMBERSHIP#${WS}`)).toBeUndefined();
    expect(find(`USER#${COLLEAGUE}`, `PROJECT_MEMBERSHIP#${PROJECT}`)).toBeUndefined();
    expect((await request(app).get(`/projects/${PROJECT}/tasks`).set(as(COLLEAGUE))).status).toBe(404);
  });

  it("keeps someone who's also on a Project directly on it, with their tasks", async () => {
    seed([
      member(projectKey, COLLEAGUE, "member"),
      lookup(COLLEAGUE, "PROJECT", PROJECT),
      { pk: projectKey, sk: "TASK#theirs", name: "theirs", projectId: PROJECT, assignedToUserId: COLLEAGUE },
    ]);
    await request(app).delete(`/workspaces/${WS}/members/${COLLEAGUE}`).set(as(COLLEAGUE));
    expect(find(projectKey, "TASK#theirs")?.assignedToUserId).toBe(COLLEAGUE);
    expect(find(`USER#${COLLEAGUE}`, `PROJECT_MEMBERSHIP#${PROJECT}`)).toBeDefined();
  });
});

describe("a Workspace and Areas (AREAS.md, Filing)", () => {
  it("is never filed under one, even with a filing saved before", async () => {
    seed([{ pk: `USER#${COLLEAGUE}`, sk: "AREA#legal", type: "AREA", name: "Legal", kind: "life" }, { ...lookup(COLLEAGUE, "WORKSPACE", WS), areaIds: ["legal"] }]);
    expect((await request(app).put(`/workspaces/${WS}/area`).set(as(COLLEAGUE)).send({ areaIds: ["legal"] })).status).toBe(404);
    expect((await request(app).get("/workspaces").set(as(COLLEAGUE))).body[0]).not.toHaveProperty("areaIds");
  });
});

describe("Workspace invite links", () => {
  it("join the Workspace with the link's role", async () => {
    const link = await request(app).post(`/workspaces/${WS}/invite-links`).send({ role: "member" });
    expect(link.body.token).toBe(`workspace:${WS}:${link.body.id}`);

    const preview = await request(app).post("/invites/preview").set(as(OUTSIDER)).send({ token: link.body.token });
    expect(preview.body).toEqual({ kind: "workspace", name: "PIN", role: "staff", currentRole: null });

    const accepted = await request(app).post("/invites/accept").set(as(OUTSIDER)).send({ token: link.body.token });
    expect(accepted.body).toEqual({ kind: "workspace", workspace: { id: WS, name: "PIN", role: "staff", priorityLevelId: null, sprintAnchor: null } });
    expect((await request(app).get("/projects").set(as(OUTSIDER))).body.map((p: { id: string }) => p.id)).toEqual([PROJECT]);
  });

  it("are managed by the Workspace's owners only", async () => {
    expect((await request(app).post(`/workspaces/${WS}/invite-links`).set(as(COLLEAGUE)).send({ role: "member" })).status).toBe(403);
  });
});

describe("roles by section (PERMISSIONS.md)", () => {
  it("let Managers invite and change people, but never owners", async () => {
    seed([member(wsKey, "boss", "manager")]);
    await request(app).put(`/workspaces/${WS}/members/${READER}`).set(as("boss")).send({ role: "partner" }).expect(200);
    expect((await request(app).put(`/workspaces/${WS}/members/${READER}`).set(as("boss")).send({ role: "owner" })).status).toBe(403);
    expect((await request(app).put(`/workspaces/${WS}/members/${OWNER}`).set(as("boss")).send({ role: "viewer" })).status).toBe(403);
    expect((await request(app).delete(`/workspaces/${WS}/members/${OWNER}`).set(as("boss"))).status).toBe(403);
    expect((await request(app).post(`/workspaces/${WS}/invite-links`).set(as("boss")).send({ role: "partner" })).status).toBe(201);
    expect((await request(app).post(`/workspaces/${WS}/invite-links`).set(as("boss")).send({ role: "manager" })).status).toBe(400);
    expect((await request(app).put(`/workspaces/${WS}/members/${READER}`).set(as(COLLEAGUE)).send({ role: "staff" })).status).toBe(403);
  });

  it("let Partners work on tasks and see the tracker, but not change it", async () => {
    seed([member(wsKey, "daniel", "partner"), { pk: projectKey, sk: "TRACKER_ROW#ops", type: "TRACKER_ROW", tab: "assets", cells: { name: "Trust" }, position: 1 }]);
    await request(app).post(`/projects/${PROJECT}/tasks`).set(as("daniel")).send({ name: "Intro to Oneday" }).expect(201);
    expect((await request(app).get(`/projects/${PROJECT}/tracker`).set(as("daniel"))).body).toHaveLength(1);
    expect((await request(app).put(`/projects/${PROJECT}/tracker/ops`).set(as("daniel")).send({ cells: { name: "x" } })).status).toBe(403);
    expect((await request(app).post(`/projects/${PROJECT}/drive`).set(as("daniel")).send({ kind: "note", name: "x" })).status).toBe(403);
    expect((await request(app).post(`/workspaces/${WS}/projects`).set(as("daniel")).send({ name: "x" })).status).not.toBe(201);
  });
});

describe("each person's ladder level for a Workspace or Project", () => {
  it("is their own: set by anyone on it, kept in their own lookup, and only one of their levels", async () => {
    seed([{ pk: `USER#${READER}`, sk: "PRIORITY_LEVEL#safety", type: "PRIORITY_LEVEL", name: "Safety", order: 1 }]);
    const placed = await request(app).put(`/workspaces/${WS}/level`).set(as(READER)).send({ priorityLevelId: "safety" });
    expect(placed.body).toMatchObject({ id: WS, role: "viewer", priorityLevelId: "safety" });
    expect((await request(app).get("/workspaces")).body[0].priorityLevelId).toBeNull();
    expect((await request(app).put(`/workspaces/${WS}/level`).set(as(READER)).send({ priorityLevelId: "not-mine" })).status).toBe(400);
    expect((await request(app).put(`/workspaces/${WS}/level`).set(as(READER)).send({ priorityLevelId: null })).body.priorityLevelId).toBeNull();
    expect((await request(app).put(`/workspaces/${WS}/level`).set(as(OUTSIDER)).send({})).status).toBe(404);
  });

  it("on a Project reached through its Workspace, makes the person's lookup and keeps their Areas", async () => {
    seed([{ pk: `USER#${COLLEAGUE}`, sk: "PRIORITY_LEVEL#esteem", type: "PRIORITY_LEVEL", name: "Esteem", order: 3 }]);
    const placed = await request(app).put(`/projects/${PROJECT}`).set(as(COLLEAGUE)).send({ priorityLevelId: "esteem" });
    expect(placed.body).toMatchObject({ id: PROJECT, priorityLevelId: "esteem", areaIds: [] });
    await request(app).put(`/projects/${PROJECT}`).set(as(COLLEAGUE)).send({ areaIds: [] }).expect(200);
    expect(find(`USER#${COLLEAGUE}`, `PROJECT_MEMBERSHIP#${PROJECT}`)).toMatchObject({ priorityLevelId: "esteem" });
  });
});

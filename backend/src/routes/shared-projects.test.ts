import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { TableItem } from "../db/client";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "owner@example.com", displayName: "Owner" }),
}));

/** Shared Projects, their members and their tasks — see COLLABORATION.md. */
const app = createApp();

const OWNER = TEST_USER_ID;
const MEMBER = "member-user";
const VIEWER = "viewer-user";
const OUTSIDER = "outsider-user";
const PROJECT = "proj";
const projectKey = `PROJECT#${PROJECT}`;

const member = (userId: string, role: string): TableItem => ({ pk: projectKey, sk: `MEMBER#${userId}`, role, email: `${userId}@example.com` });
const membership = (userId: string): TableItem => ({ pk: `USER#${userId}`, sk: `PROJECT_MEMBERSHIP#${PROJECT}` });
const sharedTask = (id: string, fields: Record<string, unknown> = {}): TableItem => ({ pk: projectKey, sk: `TASK#${id}`, name: id, projectId: PROJECT, ...fields });

/** A Project with an owner (also the backup person), a member and a viewer. */
function seedProject(extra: TableItem[] = []) {
  resetTable([
    { pk: projectKey, sk: "METADATA", type: "PROJECT", name: "MAF launch", backupAssigneeUserId: OWNER },
    member(OWNER, "owner"),
    member(MEMBER, "member"),
    member(VIEWER, "viewer"),
    membership(OWNER),
    membership(MEMBER),
    membership(VIEWER),
    ...extra,
  ]);
}

const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const find = (pk: string, sk: string) => allItems().find((item) => item.pk === pk && item.sk === sk);

beforeEach(() => seedProject());

describe("creating and listing shared Projects", () => {
  it("makes the creator its owner and backup person, filed under their own Areas", async () => {
    resetTable([{ pk: `USER#${OWNER}`, sk: "AREA#home", name: "Home", kind: "life" }]);
    const response = await request(app).post("/projects").send({ name: "Garden", shared: true, areaIds: ["home"] });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      name: "Garden",
      shared: true,
      role: "owner",
      areaIds: ["home"],
      settings: { showUnassignedToEveryone: true, unassignedPriorityCutoff: 3, includeUnassignedDueSoon: true, backupAssigneeUserId: OWNER },
    });
    const pk = `PROJECT#${response.body.id}`;
    expect(find(pk, `MEMBER#${OWNER}`)).toMatchObject({ role: "owner", email: "owner@example.com", displayName: "Owner" });
    expect(find(`USER#${OWNER}`, `PROJECT_MEMBERSHIP#${response.body.id}`)).toMatchObject({ areaIds: ["home"] });
  });

  it("lists personal and shared Projects together, each saying which it is", async () => {
    seedProject([{ pk: `USER#${OWNER}`, sk: "PROJECT#own", name: "Groceries", areaIds: [] }]);
    const response = await request(app).get("/projects");
    expect(response.body.map((project: { id: string; shared: boolean; role: string | null }) => [project.id, project.shared, project.role])).toEqual([
      ["own", false, null],
      [PROJECT, true, "owner"],
    ]);
  });

  it("leaves shared Projects out of what an agent acting for the user sees", async () => {
    const response = await request(app).get("/projects").set(TEST_ACTOR_HEADER, "agent");
    expect(response.body).toEqual([]);
  });
});

describe("shared Project settings", () => {
  it("lets an owner change the name and settings", async () => {
    const response = await request(app).put(`/projects/${PROJECT}`).send({ name: "MAF", unassignedPriorityCutoff: 5, backupAssigneeUserId: MEMBER });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: "MAF", settings: { unassignedPriorityCutoff: 5, backupAssigneeUserId: MEMBER } });
  });

  it("refuses settings from a member", async () => {
    const response = await request(app).put(`/projects/${PROJECT}`).set(as(MEMBER)).send({ unassignedPriorityCutoff: 5 });
    expect(response.status).toBe(403);
  });

  it("lets anyone file it under their own Areas, without changing anyone else's", async () => {
    seedProject([{ pk: `USER#${VIEWER}`, sk: "AREA#work", type: "AREA", name: "Work", kind: "work" }]);
    const response = await request(app).put(`/projects/${PROJECT}`).set(as(VIEWER)).send({ areaIds: ["work"] });
    expect(response.body.areaIds).toEqual(["work"]);
    expect(find(`USER#${OWNER}`, `PROJECT_MEMBERSHIP#${PROJECT}`)?.areaIds).toBeUndefined();
  });

  it("refuses a viewer as the backup person", async () => {
    const response = await request(app).put(`/projects/${PROJECT}`).send({ backupAssigneeUserId: VIEWER });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("backupAssigneeUserId must be an owner or member of the Project");
  });

  it("refuses a priority cutoff outside 1–10", async () => {
    const response = await request(app).put(`/projects/${PROJECT}`).send({ unassignedPriorityCutoff: 11 });
    expect(response.status).toBe(400);
  });
});

describe("shared Project tasks", () => {
  it("stores a task in the Project with no ladder fields", async () => {
    const response = await request(app).post(`/projects/${PROJECT}/tasks`).set(as(MEMBER)).send({ name: "Draft brief", importance: 2 });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ projectId: PROJECT, importance: 2, priorityLevelId: null, areaIds: [], status: "Backlog", createdBy: MEMBER });
    expect(allItems().filter((item) => item.pk === projectKey && item.sk.startsWith("TASK#"))).toHaveLength(1);
  });

  it("refuses Areas or a ladder level on a shared task", async () => {
    const response = await request(app).post(`/projects/${PROJECT}/tasks`).send({ name: "x", priorityLevelId: "safety" });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Tasks in a shared Project have no Areas or ladder level");
  });

  it("assigns to owners and members, never viewers or outsiders", async () => {
    const assign = (userId: string) => request(app).post(`/projects/${PROJECT}/tasks`).send({ name: "x", assignedToUserId: userId });
    expect((await assign(MEMBER)).status).toBe(201);
    expect((await assign(VIEWER)).status).toBe(400);
    expect((await assign(OUTSIDER)).status).toBe(400);
  });

  it("lets a viewer read tasks but not change them", async () => {
    seedProject([sharedTask("t1")]);
    expect((await request(app).get(`/projects/${PROJECT}/tasks`).set(as(VIEWER))).body.map((t: { id: string }) => t.id)).toEqual(["t1"]);
    expect((await request(app).put(`/projects/${PROJECT}/tasks/t1`).set(as(VIEWER)).send({ status: "Done" })).status).toBe(403);
  });

  it("answers 404 to someone not on the Project, and to an agent acting for a member", async () => {
    expect((await request(app).get(`/projects/${PROJECT}/tasks`).set(as(OUTSIDER))).status).toBe(404);
    expect((await request(app).get(`/projects/${PROJECT}/tasks`).set(TEST_ACTOR_HEADER, "agent")).status).toBe(404);
  });

  it("refuses an assignee on a personal task", async () => {
    const response = await request(app).post("/tasks").send({ name: "x", assignedToUserId: MEMBER });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Only tasks in shared Projects have a Lead or people Involved");
  });
});

describe("Project members", () => {
  it("lists everyone on the Project with their role", async () => {
    const response = await request(app).get(`/projects/${PROJECT}/members`).set(as(VIEWER));
    expect(response.body.map((m: { userId: string; role: string }) => [m.userId, m.role])).toEqual([
      [MEMBER, "staff"],
      [OWNER, "owner"],
      [VIEWER, "viewer"],
    ]);
  });

  it("hands a leaving member's tasks to the backup person", async () => {
    seedProject([sharedTask("mine", { assignedToUserId: MEMBER }), sharedTask("other", { assignedToUserId: OWNER })]);
    const response = await request(app).delete(`/projects/${PROJECT}/members/${MEMBER}`).set(as(MEMBER));

    expect(response.status).toBe(204);
    expect(find(projectKey, "TASK#mine")?.assignedToUserId).toBe(OWNER);
    expect(find(projectKey, `MEMBER#${MEMBER}`)).toBeUndefined();
    expect(find(`USER#${MEMBER}`, `PROJECT_MEMBERSHIP#${PROJECT}`)).toBeUndefined();
  });

  it("unassigns the backup person's own tasks when they go, and clears the setting", async () => {
    seedProject([member("co-owner", "owner"), sharedTask("theirs", { assignedToUserId: OWNER })]);
    await request(app).delete(`/projects/${PROJECT}/members/${OWNER}`);

    expect(find(projectKey, "TASK#theirs")?.assignedToUserId).toBeUndefined();
    expect(find(projectKey, "METADATA")?.backupAssigneeUserId).toBeUndefined();
  });

  it("hands off the tasks of someone made a viewer", async () => {
    seedProject([sharedTask("mine", { assignedToUserId: MEMBER })]);
    const response = await request(app).put(`/projects/${PROJECT}/members/${MEMBER}`).send({ role: "viewer" });
    expect(response.body.role).toBe("viewer");
    expect(find(projectKey, "TASK#mine")?.assignedToUserId).toBe(OWNER);
  });

  it("never leaves a Project without an owner", async () => {
    expect((await request(app).delete(`/projects/${PROJECT}/members/${OWNER}`)).status).toBe(409);
    const demoted = await request(app).put(`/projects/${PROJECT}/members/${OWNER}`).send({ role: "member" });
    expect(demoted.status).toBe(409);
    expect(demoted.body.message).toBe("A Project needs at least one owner");
  });

  it("lets only owners remove other people", async () => {
    expect((await request(app).delete(`/projects/${PROJECT}/members/${VIEWER}`).set(as(MEMBER))).status).toBe(403);
  });
});

describe("deleting a shared Project", () => {
  it("removes its partition and every member's lookup, and only an owner can", async () => {
    seedProject([sharedTask("t1")]);
    expect((await request(app).delete(`/projects/${PROJECT}`).set(as(MEMBER))).status).toBe(403);

    expect((await request(app).delete(`/projects/${PROJECT}`)).status).toBe(204);
    expect(allItems()).toEqual([]);
  });
});

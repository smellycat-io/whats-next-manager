import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { TableItem } from "../db/client";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "owner@example.com", displayName: null }),
}));

/** Sharing a personal project and making a shared one personal again — see COLLABORATION.md. */
const app = createApp();

const USER = TEST_USER_ID;
const userKey = `USER#${USER}`;
const projectKey = "PROJECT#garden";
const find = (pk: string, sk: string) => allItems().find((item) => item.pk === pk && item.sk === sk);
const inPartition = (pk: string, prefix: string) => allItems().filter((item) => item.pk === pk && item.sk.startsWith(prefix));

const personalTask = (id: string, fields: Record<string, unknown> = {}): TableItem => ({
  pk: userKey,
  sk: `TASK#${id}`,
  type: "TASK",
  name: id,
  priorityLevelId: "safety",
  areaIds: [],
  ...fields,
});

describe("sharing a personal project", () => {
  beforeEach(() =>
    resetTable([
      { pk: userKey, sk: "AREA#home", name: "Home", kind: "life", defaultPriorityLevelId: "love" },
      { pk: userKey, sk: "PROJECT#garden", type: "PROJECT", name: "Garden", areaIds: ["home"] },
      personalTask("dig", { projectId: "garden", importance: 2, areaIds: ["home"], agentState: "queued" }),
      personalTask("plant", { projectId: "garden", blockedByTaskIds: ["dig", "buy-seeds"] }),
      personalTask("buy-seeds"),
      personalTask("water", { blockedByTaskIds: ["plant"] }),
      { pk: userKey, sk: "TASK_UPDATE#dig#2026-12-01T00:00:00Z#a", type: "TASK_UPDATE", taskId: "dig", text: "started" },
    ]),
  );

  it("moves the project, its tasks and their logs to the Project's own partition", async () => {
    const response = await request(app).post("/projects/garden/share");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: "garden", name: "Garden", shared: true, role: "owner", areaIds: ["home"] });
    expect(find(projectKey, "METADATA")).toMatchObject({ name: "Garden", backupAssigneeUserId: USER });
    expect(find(projectKey, `MEMBER#${USER}`)).toMatchObject({ role: "owner" });
    expect(inPartition(projectKey, "TASK#").map((task) => task.name).sort()).toEqual(["dig", "plant"]);
    expect(find(projectKey, "TASK_UPDATE#dig#2026-12-01T00:00:00Z#a")).toMatchObject({ text: "started" });

    expect(find(userKey, "PROJECT#garden")).toBeUndefined();
    expect(inPartition(userKey, "TASK#").map((task) => task.name).sort()).toEqual(["buy-seeds", "water"]);
    expect(inPartition(userKey, "TASK_UPDATE#")).toEqual([]);
  });

  it("drops ladder fields, queued agent work, and blockers outside the project", async () => {
    await request(app).post("/projects/garden/share");

    const dig = find(projectKey, "TASK#dig");
    expect(dig).toMatchObject({ importance: 2 });
    expect(dig?.priorityLevelId).toBeUndefined();
    expect(dig?.areaIds).toBeUndefined();
    expect(dig?.agentState).toBeUndefined();
    expect(find(projectKey, "TASK#plant")?.blockedByTaskIds).toEqual(["dig"]);
  });

  it("frees personal tasks that waited on a task that moved", async () => {
    await request(app).post("/projects/garden/share");
    expect(find(userKey, "TASK#water")?.blockedByTaskIds).toEqual([]);
  });

  it("waits while an agent is working on one of its tasks", async () => {
    resetTable([
      { pk: userKey, sk: "PROJECT#garden", type: "PROJECT", name: "Garden", areaIds: [] },
      personalTask("dig", { projectId: "garden", agentState: "running" }),
    ]);
    const response = await request(app).post("/projects/garden/share");
    expect(response.status).toBe(409);
    expect(find(userKey, "PROJECT#garden")).toBeDefined();
  });

  it("refuses an unknown project, one already shared, and an agent acting for the user", async () => {
    expect((await request(app).post("/projects/nope/share")).status).toBe(404);
    expect((await request(app).post("/projects/garden/share").set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
    await request(app).post("/projects/garden/share");
    expect((await request(app).post("/projects/garden/share")).status).toBe(409);
  });
});

describe("making a shared Project personal again", () => {
  beforeEach(() =>
    resetTable([
      { pk: userKey, sk: "AREA#home", name: "Home", kind: "life", defaultPriorityLevelId: "love" },
      { pk: userKey, sk: "AREA#money", name: "Money", kind: "life", defaultPriorityLevelId: "safety" },
      { pk: userKey, sk: "PRIORITY_LEVEL#safety", name: "Safety", order: 1 },
      { pk: userKey, sk: "PRIORITY_LEVEL#love", name: "Love", order: 2 },
      { pk: projectKey, sk: "METADATA", type: "PROJECT", name: "Garden", backupAssigneeUserId: USER, unassignedPriorityCutoff: 5 },
      { pk: projectKey, sk: `MEMBER#${USER}`, role: "owner" },
      { pk: projectKey, sk: "INVITE_LINK#l1", role: "member" },
      { pk: projectKey, sk: "TASK#dig", type: "TASK", name: "dig", projectId: "garden", importance: 3, assignedToUserId: USER },
      { pk: projectKey, sk: "TASK_UPDATE#dig#2026-12-01T00:00:00Z#a", type: "TASK_UPDATE", taskId: "dig", text: "started" },
      { pk: userKey, sk: "PROJECT_MEMBERSHIP#garden", type: "PROJECT_MEMBERSHIP", areaIds: ["home", "money"] },
    ]),
  );

  it("moves it back under the owner's Areas, with tasks on their ladder and no assignees", async () => {
    const response = await request(app).post("/projects/garden/unshare");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: "garden", name: "Garden", areaIds: ["home", "money"], shared: false });
    const dig = find(userKey, "TASK#dig");
    expect(dig).toMatchObject({ projectId: "garden", importance: 3, priorityLevelId: "safety", areaIds: [] });
    expect(dig?.assignedToUserId).toBeUndefined();
    expect(find(userKey, "TASK_UPDATE#dig#2026-12-01T00:00:00Z#a")).toMatchObject({ text: "started" });
  });

  it("removes the shared partition: settings, members, links and the owner's lookup", async () => {
    await request(app).post("/projects/garden/unshare");
    expect(allItems().filter((item) => item.pk === projectKey)).toEqual([]);
    expect(find(userKey, "PROJECT_MEMBERSHIP#garden")).toBeUndefined();
  });

  it("waits until no one else is on it, and only its owner can do it", async () => {
    resetTable([
      { pk: projectKey, sk: "METADATA", type: "PROJECT", name: "Garden" },
      { pk: projectKey, sk: `MEMBER#${USER}`, role: "owner" },
      { pk: projectKey, sk: "MEMBER#friend", role: "member" },
    ]);
    const response = await request(app).post("/projects/garden/unshare");
    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Remove everyone else from the Project before making it personal");
    expect((await request(app).post("/projects/garden/unshare").set(TEST_USER_HEADER, "friend")).status).toBe(403);
  });
});

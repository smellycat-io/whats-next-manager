import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "owner@example.com", displayName: null }),
}));

/** Changing a space's kind (SPACES.md): a project becoming a Workspace. */
const app = createApp();
const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const find = (pk: string, sk: string) => allItems().find((item) => item.pk === pk && item.sk === sk);
const workspaceNamed = (name: string) => allItems().find((item) => item.type === "WORKSPACE" && item.name === name);

describe("making a project a Workspace", () => {
  beforeEach(() =>
    resetTable([
      { pk: me, sk: "AREA#work", type: "AREA", name: "Work", kind: "life" },
      { pk: me, sk: "PROJECT#app", type: "PROJECT", name: "Sample app", areaIds: ["work"] },
      { pk: me, sk: "TASK#ship", type: "TASK", name: "Ship it", projectId: "app", areaIds: [] },
      { pk: me, sk: "DRIVE#project:app#spec", type: "DRIVE_ITEM", kind: "note", name: "Spec", parentId: null, body: "v1", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
      // A shared Project in no Workspace, with Sam on it as Staff.
      { pk: "PROJECT#gala", sk: "METADATA", type: "PROJECT", name: "Gala" },
      { pk: "PROJECT#gala", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
      { pk: "PROJECT#gala", sk: "MEMBER#sam", type: "MEMBER", role: "staff", email: "sam@example.com" },
      { pk: me, sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP", areaIds: [] },
      { pk: "USER#sam", sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP" },
    ]),
  );

  it("puts a personal project, with its tasks and documents, in a new Workspace of the same name, under the same Area", async () => {
    const response = await request(app).post("/projects/app/make-workspace").expect(201);
    expect(response.body).toMatchObject({ name: "Sample app", role: "owner", areaIds: ["work"] });
    const workspaceId = response.body.id;

    expect(find(me, "PROJECT#app")).toBeUndefined();
    expect(find("PROJECT#app", "METADATA")).toMatchObject({ name: "Sample app", workspaceId });
    expect(find(`WORKSPACE#${workspaceId}`, "PROJECT#app")).toMatchObject({ name: "Sample app" });
    expect(find("PROJECT#app", "TASK#ship")).toMatchObject({ name: "Ship it" });
    expect(allItems().some((item) => item.pk === "PROJECT#app" && item.name === "Spec")).toBe(true);
    expect(find(me, `WORKSPACE_MEMBERSHIP#${workspaceId}`)).toMatchObject({ areaIds: ["work"] });
  });

  it("brings a shared project's people into the Workspace with their roles", async () => {
    const { body } = await request(app).post("/projects/gala/make-workspace").expect(201);
    expect(find(`WORKSPACE#${body.id}`, "MEMBER#sam")).toMatchObject({ role: "staff", email: "sam@example.com" });
    expect(find("USER#sam", `WORKSPACE_MEMBERSHIP#${body.id}`)).toBeDefined();
    expect(find("PROJECT#gala", "METADATA")).toMatchObject({ workspaceId: body.id });
  });

  it("is the owner's to do, and only once", async () => {
    await request(app).post("/projects/gala/make-workspace").set(as("sam")).expect(403);
    await request(app).post("/projects/gala/make-workspace").expect(201);
    await request(app).post("/projects/gala/make-workspace").expect(409);
    expect(allItems().filter((item) => item.type === "WORKSPACE" && item.name === "Gala")).toHaveLength(1);
    expect(workspaceNamed("Gala")).toBeDefined();
  });
});

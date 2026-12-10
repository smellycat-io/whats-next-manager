import { describe, expect, it } from "vitest";
import type { Project, ProjectMember, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";

const project = (id: string, shared: boolean): Project => ({
  id,
  name: id,
  areaIds: [],
  isWorkRole: false,
  marketRateMin: null,
  marketRateMax: null,
  shared,
  role: shared ? "member" : null,
  settings: null,
  workspaceId: null,
});
const member = (userId: string, fields: Partial<ProjectMember> = {}): ProjectMember => ({
  userId,
  role: "member",
  email: `${userId}@example.com`,
  displayName: null,
  joinedAt: null,
  via: "project",
  ...fields,
});
const task = (fields: Partial<Task>) => ({ projectId: null, areaIds: [], assignedToUserId: null, ...fields }) as Task;

const directory = new TaskDirectory({
  projects: [project("own", false), project("club", true), project("band", true)],
  members: new Map([["club", [member("ana", { displayName: "Ana" }), member("bo")]]]),
});

describe("TaskDirectory and shared Projects", () => {
  it("offers only personal projects for filing a personal task", () => {
    expect(directory.personalProjectsByName().map((p) => p.id)).toEqual(["own"]);
  });

  it("lets a task wait only on tasks in the same space", () => {
    expect(directory.canWaitOn(task({}), task({ projectId: "own" }))).toBe(true);
    expect(directory.canWaitOn(task({ projectId: "club" }), task({ projectId: "club" }))).toBe(true);
    expect(directory.canWaitOn(task({ projectId: "club" }), task({ projectId: "band" }))).toBe(false);
    expect(directory.canWaitOn(task({}), task({ projectId: "club" }))).toBe(false);
  });

  it("names the assignee by name, else email, and no one once they've left", () => {
    expect(directory.assigneeName(task({ projectId: "club", assignedToUserId: "ana" }))).toBe("Ana");
    expect(directory.assigneeName(task({ projectId: "club", assignedToUserId: "bo" }))).toBe("bo@example.com");
    expect(directory.assigneeName(task({ projectId: "club", assignedToUserId: "gone" }))).toBeNull();
    expect(directory.assigneeName(task({ projectId: "club" }))).toBeNull();
  });
});

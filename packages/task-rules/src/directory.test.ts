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
  role: shared ? "staff" : null,
  settings: null,
  workspaceId: null,
  priorityLevelId: null,
});
const member = (userId: string, fields: Partial<ProjectMember> = {}): ProjectMember => ({
  userId,
  role: "staff",
  email: `${userId}@example.com`,
  displayName: null,
  joinedAt: null,
  via: "project",
  ...fields,
});
const task = (fields: Partial<Task>) => ({ projectId: null, areaIds: [], assignedToUserId: null, ...fields }) as Task;

const directory = new TaskDirectory({
  projects: [project("own", false), project("club", true), project("band", true), { ...project("gig", true), role: "viewer" }],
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

  it("lets the user change any task but a shared Project's they only view", () => {
    expect(directory.canEdit(task({}))).toBe(true);
    expect(directory.canEdit(task({ projectId: "own" }))).toBe(true);
    expect(directory.canEdit(task({ projectId: "club" }))).toBe(true);
    expect(directory.canEdit(task({ projectId: "gig" }))).toBe(false);
  });

  it("names the assignee by name, else the start of their email, Unassigned when none, and no one once they've left", () => {
    expect(directory.assigneeName(task({ projectId: "club", assignedToUserId: "ana" }))).toBe("Ana");
    expect(directory.assigneeName(task({ projectId: "club", assignedToUserId: "bo" }))).toBe("bo");
    expect(directory.assigneeName(task({ projectId: "club", assignedToUserId: "gone" }))).toBeNull();
    expect(directory.assigneeName(task({ projectId: "club" }))).toBe("Unassigned");
    expect(directory.assigneeName(task({ projectId: "own" }))).toBeNull();
    expect(directory.assigneeName(task({}))).toBeNull();
  });
});

describe("TaskDirectory.filedUnder", () => {
  const filing = new TaskDirectory({
    areas: [
      { id: "pin", name: "PIN", kind: "work", defaultPriorityLevelId: "safety", sharedWorkspaceId: null },
      { id: "home", name: "Personal", kind: "life", defaultPriorityLevelId: "love", sharedWorkspaceId: null },
    ],
    projects: [{ ...project("maf", false), name: "MAF engagement", areaIds: ["pin"] }],
  });

  it("names the project, then its Areas, or the task's own Areas when it has them", () => {
    expect(filing.filedUnder(task({ projectId: "maf" }))).toBe("MAF engagement · PIN");
    expect(filing.filedUnder(task({ projectId: "maf", areaIds: ["home"] }))).toBe("MAF engagement · Personal");
    expect(filing.filedUnder(task({ areaIds: ["home"] }))).toBe("Personal");
  });

  it("is empty for an Unsorted task", () => {
    expect(filing.filedUnder(task({}))).toBe("");
  });
});

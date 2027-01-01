import { describe, expect, it } from "vitest";
import type { Area, Project, ProjectMember, Task, Workspace } from "life-dashboard-shared-types";
import { TaskDirectory, filingOf, mayFileUnderArea } from "./directory";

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

  it("names the project, its Area, then the task's own Areas, which add to it", () => {
    expect(filing.filedUnder(task({ projectId: "maf" }))).toBe("MAF engagement · PIN");
    expect(filing.filedUnder(task({ projectId: "maf", areaIds: ["home"] }))).toBe("MAF engagement · PIN · Personal");
    expect(filing.filedUnder(task({ areaIds: ["home"] }))).toBe("Personal");
  });

  it("is empty for an Unsorted task", () => {
    expect(filing.filedUnder(task({}))).toBe("");
  });
});

describe("filing under Areas (AREAS.md, Filing)", () => {
  const area = (id: string) => ({ id, name: id, kind: "life", defaultPriorityLevelId: null }) as unknown as Area;
  const space = (id: string, fields: Partial<Project>): Project => ({ ...project(id, false), name: id, ...fields });
  const workspace = (id: string): Workspace => ({ id, name: id, role: "owner", priorityLevelId: null, sprintAnchor: null });
  // PIN and KAWS were filed under Areas before January 1, 2027, while in the PMI Workspace.
  const filing = new TaskDirectory({
    areas: [area("legal"), area("health")],
    workspaces: [workspace("pmi")],
    projects: [
      space("divorce", { areaIds: ["legal"] }),
      space("will", { areaIds: ["gone"] }),
      space("errands", {}),
      space("trust", { shared: true, areaIds: ["health"] }),
      space("maf", { shared: true, workspaceId: "pmi", areaIds: [] }),
      space("pin", { shared: true, workspaceId: "pmi", areaIds: ["health"] }),
      space("kaws", { shared: true, workspaceId: "pmi", areaIds: ["legal"] }),
    ],
  });
  const names = (items: { name: string }[]) => items.map((item) => item.name);

  it("files a personal project, or a shared one in no Workspace, under its Area", () => {
    expect(names(filing.filedInArea("legal"))).toEqual(["divorce"]);
    expect(names(filing.filedInArea("health"))).toEqual(["trust"]);
    expect(filing.effectiveAreaIds(task({ projectId: "trust" }))).toEqual(["health"]);
  });

  it("keeps a Workspace's Project under its Workspace, whatever filing was saved, and its tasks out of the Area", () => {
    expect(names(filing.projectsInWorkspace("pmi"))).toEqual(["kaws", "maf", "pin"]);
    expect(filing.project("pin")?.areaIds).toEqual([]);
    expect(filing.effectiveAreaIds(task({ projectId: "pin" }))).toEqual([]);
    expect(filing.effectiveAreaIds(task({ projectId: "kaws" }))).toEqual([]);
  });

  it("leaves a project filed under an Area that's gone in the Projects section", () => {
    expect(names(filing.unfiledProjects())).toEqual(["errands", "will"]);
  });

  it("drops a project's filing once it's in a Workspace", () => {
    expect(filingOf({ areaIds: ["legal"], workspaceId: null })).toEqual(["legal"]);
    expect(filingOf({ areaIds: ["legal"], workspaceId: "pmi" })).toEqual([]);
    expect(mayFileUnderArea({ workspaceId: null })).toBe(true);
    expect(mayFileUnderArea({ workspaceId: "pmi" })).toBe(false);
  });
});

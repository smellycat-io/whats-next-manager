import { describe, expect, it } from "vitest";
import type { Area, Project, ProjectMember, Task, Workspace } from "life-dashboard-shared-types";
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
  const workspace = (id: string, areaIds: string[]): Workspace => ({ id, name: id, role: "owner", priorityLevelId: null, areaIds, sprintAnchor: null });
  const filing = new TaskDirectory({
    areas: [area("legal"), area("health")],
    workspaces: [workspace("pmi", ["legal"]), workspace("pen", [])],
    projects: [
      space("divorce", { areaIds: ["legal"] }),
      space("will", { areaIds: ["gone"] }),
      space("errands", {}),
      space("maf", { shared: true, workspaceId: "pmi", areaIds: [] }),
      space("pin", { shared: true, workspaceId: "pmi", areaIds: ["health"] }),
      space("kaws", { shared: true, workspaceId: "pmi", areaIds: ["legal"] }),
      space("gala", { shared: true, workspaceId: "pen", areaIds: ["health"] }),
    ],
  });
  const names = (items: { name: string }[]) => items.map((item) => item.name);

  it("lists a Workspace under its Area, with the Projects that go with it", () => {
    expect(names(filing.filedInArea("legal").workspaces)).toEqual(["pmi"]);
    expect(names(filing.projectsListedInWorkspace("pmi"))).toEqual(["kaws", "maf"]);
  });

  it("moves a Project filed under another Area there, out of its Workspace", () => {
    expect(names(filing.filedInArea("health").projects)).toEqual(["gala", "pin"]);
    expect(names(filing.projectsListedInWorkspace("pen"))).toEqual([]);
  });

  it("leaves unfiled spaces, and those filed under an Area that's gone, in their own sections", () => {
    expect(names(filing.filedInArea("legal").projects)).toEqual(["divorce"]);
    expect(names(filing.unfiledWorkspaces())).toEqual(["pen"]);
    expect(names(filing.unfiledProjects())).toEqual(["errands", "will"]);
  });

  it("gives a task its Workspace's Area when neither it nor its Project is filed", () => {
    expect(filing.effectiveAreaIds(task({ projectId: "maf" }))).toEqual(["legal"]);
    expect(filing.effectiveAreaIds(task({ projectId: "pin" }))).toEqual(["health"]);
    expect(filing.effectiveAreaIds(task({ projectId: "maf", areaIds: ["health"] }))).toEqual(["legal", "health"]);
    expect(filing.effectiveAreaIds(task({ projectId: "maf", areaIds: ["legal"] }))).toEqual(["legal"]);
    expect(filing.effectiveAreaIds(task({ projectId: "gala" }))).toEqual(["health"]);
  });
});

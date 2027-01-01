import { describe, expect, it } from "vitest";
import type { Area, Project, Task, TrackerRow, Workspace } from "life-dashboard-shared-types";
import { contextOf, projectCards, sprintLists, tasksInScope, trackerSpaces } from "./dashboard";
import { TaskDirectory } from "./directory";
import { NOT_IN_A_PROJECT, areaParts } from "./filters";

/** An Area's dashboard (AREAS.md, Dashboard), on made-up Legal data. */
const TODAY = "2026-12-18";
const ME = "me";
const area = (id: string, name: string) => ({ id, name, kind: "life", defaultPriorityLevelId: null }) as unknown as Area;
const project = (id: string, fields: Partial<Project> = {}): Project => ({
  id,
  name: id,
  areaIds: [],
  isWorkRole: false,
  marketRateMin: null,
  marketRateMax: null,
  shared: false,
  role: null,
  settings: null,
  workspaceId: null,
  priorityLevelId: null,
  ...fields,
});
const workspace = (id: string, role: Workspace["role"] = "owner"): Workspace => ({ id, name: id.toUpperCase(), role, priorityLevelId: null, sprintAnchor: null });
const task = (id: string, fields: Partial<Task> = {}) => ({ id, name: id, projectId: null, areaIds: [], deadline: null, completed: false, status: "To Do", assignedToUserId: null, ...fields }) as Task;
const row = (id: string, questions: string) => ({ id, tab: "programs", ledBy: null, position: 1, cells: { name: id, questions }, clientAnswer: null, taskId: null, updatedAt: "", updatedBy: "" }) as TrackerRow;

// PMI's Projects were filed under Legal and Health before January 1, 2027: that filing is ignored now (AREAS.md, Filing).
const directory = new TaskDirectory({
  areas: [area("legal", "Legal"), area("health", "Health")],
  workspaces: [workspace("pmi"), workspace("clinic")],
  projects: [
    project("divorce", { name: "Divorce", areaIds: ["legal"] }),
    project("lease", { name: "Lease dispute", areaIds: ["legal"] }),
    project("trust", { name: "Trust", shared: true, role: "owner", areaIds: ["legal"] }),
    project("maf", { name: "MAF", shared: true, role: "owner", workspaceId: "pmi", areaIds: ["legal"] }),
    project("pen", { name: "PEN", shared: true, role: "viewer", workspaceId: "pmi", areaIds: ["health"] }),
    project("gala", { name: "Gala", shared: true, role: "partner", workspaceId: "clinic", areaIds: ["legal"] }),
  ],
});
const all = [
  task("attorney", { projectId: "divorce", deadline: "2026-12-19" }),
  task("will", { areaIds: ["legal"], deadline: "2026-12-28" }),
  task("trustee", { projectId: "trust", deadline: "2026-12-23", assignedToUserId: "sam" }),
  task("deck", { projectId: "maf", deadline: "2026-12-20", assignedToUserId: "sam" }),
  task("venue", { projectId: "pen", deadline: "2026-12-21" }),
  task("checkup", { areaIds: ["health"], deadline: "2026-12-22" }),
];
const scope = { kind: "area" as const, id: "legal" };
const inLegal = tasksInScope(all, scope, directory);

describe("an Area's dashboard", () => {
  it("has the Area's tasks: its own, and those of the projects filed under it, never a Workspace's", () => {
    expect(inLegal.map((each) => each.id)).toEqual(["attorney", "will", "trustee"]);
  });

  it("lists the sprint by filed project, then Not in a project", () => {
    const lists = sprintLists(inLegal, scope, directory, ME, TODAY);
    expect(lists.map((list) => [list.label, list.tasks.map((each) => each.id)])).toEqual([
      ["Your tasks", ["attorney", "will"]],
      ["All tasks", ["attorney", "trustee", "will"]],
      ["Divorce", ["attorney"]],
      ["Trust", ["trustee"]],
      ["Not in a project", ["will"]],
    ]);
    expect(areaParts("legal", directory).at(-1)?.key).toBe(NOT_IN_A_PROJECT);
  });

  it("offers each filed project and Not in a project as the List's and Kanban's Show choices", () => {
    const parts = areaParts("legal", directory);
    expect(parts.map((part) => part.label)).toEqual(["Divorce", "Lease dispute", "Trust", "Not in a project"]);
    expect(parts.map((part) => inLegal.filter(part.matches).map((each) => each.id))).toEqual([["attorney"], [], ["trustee"], ["will"]]);
  });

  it("names where a row's task sits as the Area and its project", () => {
    expect(contextOf(inLegal[0], scope, directory)).toBe("Legal · Divorce");
    expect(contextOf(inLegal[1], scope, directory)).toBe("Legal");
  });

  it("has a card for each filed project, even with nothing open", () => {
    const trust = { space: { kind: "project" as const, id: "trust" }, name: "Trust", rows: [row("utah", "When?")] };
    const cards = projectCards(scope, inLegal, [trust], directory, TODAY);
    expect(cards.map(({ name, detail, progress, openQuestions, opens }) => [name, detail, progress.total, openQuestions, opens])).toEqual([
      ["Divorce", "Project · filed under Legal", 1, 0, { kind: "project", id: "divorce" }],
      ["Lease dispute", "Project · filed under Legal", 0, 0, { kind: "project", id: "lease" }],
      ["Trust", "Shared project · filed under Legal", 1, 1, { kind: "project", id: "trust" }],
    ]);
  });

  it("reads the trackers of the filed shared projects whose programs the person can see", () => {
    expect(trackerSpaces(scope, directory).map((each) => `${each.space.kind}/${each.space.id}`)).toEqual(["project/trust"]);
  });
});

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
const workspace = (id: string, areaIds: string[], role: Workspace["role"] = "owner"): Workspace => ({ id, name: id.toUpperCase(), role, priorityLevelId: null, areaIds, sprintAnchor: null });
const task = (id: string, fields: Partial<Task> = {}) => ({ id, name: id, projectId: null, areaIds: [], deadline: null, completed: false, status: "To Do", assignedToUserId: null, ...fields }) as Task;
const row = (id: string, questions: string) => ({ id, tab: "programs", ledBy: null, position: 1, cells: { name: id, questions }, clientAnswer: null, taskId: null, updatedAt: "", updatedBy: "" }) as TrackerRow;

const directory = new TaskDirectory({
  areas: [area("legal", "Legal"), area("health", "Health")],
  workspaces: [workspace("pmi", ["legal"]), workspace("clinic", [])],
  projects: [
    project("divorce", { name: "Divorce", areaIds: ["legal"] }),
    project("lease", { name: "Lease dispute", areaIds: ["legal"] }),
    project("maf", { name: "MAF", shared: true, role: "owner", workspaceId: "pmi" }),
    project("pen", { name: "PEN", shared: true, role: "viewer", workspaceId: "pmi", areaIds: ["health"] }),
    project("gala", { name: "Gala", shared: true, role: "partner", workspaceId: "clinic", areaIds: ["legal"] }),
  ],
});
const all = [
  task("attorney", { projectId: "divorce", deadline: "2026-12-19" }),
  task("will", { areaIds: ["legal"], deadline: "2026-12-28" }),
  task("deck", { projectId: "maf", deadline: "2026-12-20", assignedToUserId: "sam" }),
  task("venue", { projectId: "pen", deadline: "2026-12-21" }),
  task("checkup", { areaIds: ["health"], deadline: "2026-12-22" }),
];
const scope = { kind: "area" as const, id: "legal" };
const inLegal = tasksInScope(all, scope, directory);

describe("an Area's dashboard", () => {
  it("has the Area's tasks: its own, and those of what's filed under it", () => {
    expect(inLegal.map((each) => each.id)).toEqual(["attorney", "will", "deck"]);
  });

  it("lists the sprint by filed space, then Not in a project", () => {
    const lists = sprintLists(inLegal, scope, directory, ME, TODAY);
    expect(lists.map((list) => [list.label, list.tasks.map((each) => each.id)])).toEqual([
      ["Your tasks", ["attorney", "will"]],
      ["All tasks", ["attorney", "deck", "will"]],
      ["PMI", ["deck"]],
      ["Divorce", ["attorney"]],
      ["Not in a project", ["will"]],
    ]);
    expect(areaParts("legal", directory).at(-1)?.key).toBe(NOT_IN_A_PROJECT);
  });

  it("offers each filed space and Not in a project as the List's and Kanban's Show choices", () => {
    const parts = areaParts("legal", directory);
    expect(parts.map((part) => part.label)).toEqual(["PMI", "Divorce", "Gala", "Lease dispute", "Not in a project"]);
    expect(parts.map((part) => inLegal.filter(part.matches).map((each) => each.id))).toEqual([["deck"], ["attorney"], [], [], ["will"]]);
  });

  it("names where a row's task sits as the Area and its project", () => {
    expect(contextOf(inLegal[0], scope, directory)).toBe("Legal · Divorce");
    expect(contextOf(inLegal[1], scope, directory)).toBe("Legal");
  });

  it("has a card for each filed space, Workspaces first, even with nothing open", () => {
    const pmi = { space: { kind: "workspace" as const, id: "pmi" }, name: "PMI", rows: [row("kaws", "Who pays?")] };
    const maf = { space: { kind: "project" as const, id: "maf" }, name: "MAF", rows: [row("utah", "When?")] };
    const cards = projectCards(scope, inLegal, [pmi, maf], directory, TODAY);
    expect(cards.map(({ name, detail, progress, openQuestions, opens }) => [name, detail, progress.total, openQuestions, opens])).toEqual([
      ["PMI", "Workspace · filed under Legal", 1, 2, { kind: "workspace", id: "pmi" }],
      ["Divorce", "Project · filed under Legal", 1, 0, { kind: "project", id: "divorce" }],
      ["Gala", "Shared project · filed under Legal", 0, 0, { kind: "project", id: "gala" }],
      ["Lease dispute", "Project · filed under Legal", 0, 0, { kind: "project", id: "lease" }],
    ]);
  });

  it("reads the trackers of filed Workspaces and the shared projects whose programs the person can see", () => {
    expect(trackerSpaces(scope, directory).map((each) => `${each.space.kind}/${each.space.id}`)).toEqual(["workspace/pmi", "project/maf", "project/gala"]);
  });
});

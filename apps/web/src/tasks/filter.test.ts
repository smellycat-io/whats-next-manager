import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "life-dashboard-task-rules";
import { ALL_TASKS, MY_TASKS, deskFromHash, deskHash, epicFromHash, epicHash, filterFromHash, filterTitle, hashFor, isSameFilter, matchesFilter } from "./filter";

const directory = new TaskDirectory({
  areas: [
    { id: "pin", name: "PIN", kind: "work", defaultPriorityLevelId: "safety", sharedWorkspaceId: null },
    { id: "home", name: "Home", kind: "life", defaultPriorityLevelId: "love", sharedWorkspaceId: null },
  ],
  projects: [
    { id: "maf", name: "MAF engagement", areaIds: ["pin"], isWorkRole: true, marketRateMin: null, marketRateMax: null, shared: false, role: null, settings: null, workspaceId: null, priorityLevelId: null },
    { id: "club", name: "Book club", areaIds: ["home"], isWorkRole: false, marketRateMin: null, marketRateMax: null, shared: true, role: "staff", settings: null, workspaceId: null, priorityLevelId: null },
    { id: "launch", name: "Launch", areaIds: [], isWorkRole: false, marketRateMin: null, marketRateMax: null, shared: true, role: "staff", settings: null, workspaceId: "acme", priorityLevelId: null },
  ],
  workspaces: [{ id: "acme", name: "Acme", role: "staff", priorityLevelId: null, areaIds: [], sprintAnchor: null }],
});

const task = (fields: Partial<Task>) => ({ projectId: null, areaIds: [], ...fields }) as Task;

describe("desk pages' addresses (DESKS.md)", () => {
  it("sit under their space's page, which the sidebar still shows as current", () => {
    const hash = deskHash({ kind: "project", id: "maf" }, "trust");
    expect(hash).toBe("#project/maf/desk/trust");
    expect(deskFromHash(hash)).toBe("trust");
    expect(filterFromHash(hash)).toEqual({ kind: "project", id: "maf" });
    expect(deskFromHash("#project/maf")).toBeNull();
  });
});

describe("epic pages' addresses (EPICS.md)", () => {
  it("sit under their Workspace's page, and aren't taken for a desk", () => {
    const hash = epicHash("pmi", "trust");
    expect(hash).toBe("#workspace/pmi/epic/trust");
    expect([epicFromHash(hash), deskFromHash(hash)]).toEqual(["trust", null]);
    expect(filterFromHash(hash)).toEqual({ kind: "workspace", id: "pmi" });
    expect(epicFromHash("#project/maf/desk/trust")).toBeNull();
  });
});

describe("filterFromHash and hashFor", () => {
  it("round-trips Area and project filters, and reads anything else as every task", () => {
    expect(filterFromHash(hashFor({ kind: "area", id: "pin" }))).toEqual({ kind: "area", id: "pin" });
    expect(filterFromHash(hashFor({ kind: "project", id: "a b" }))).toEqual({ kind: "project", id: "a b" });
    expect(filterFromHash(hashFor(MY_TASKS))).toEqual(MY_TASKS);
    expect(filterFromHash(hashFor({ kind: "workspace", id: "acme" }))).toEqual({ kind: "workspace", id: "acme" });
    expect(filterFromHash("#todos")).toEqual(ALL_TASKS);
    expect(filterFromHash("#set-password?email=x")).toEqual(ALL_TASKS);
    expect(filterFromHash("")).toEqual(ALL_TASKS);
  });
});

describe("matchesFilter", () => {
  it("narrows a Workspace to its Projects' tasks, and titles it by name", () => {
    const acme = { kind: "workspace", id: "acme" } as const;
    expect(matchesFilter(task({ projectId: "launch" }), acme, directory)).toBe(true);
    expect(matchesFilter(task({ projectId: "club" }), acme, directory)).toBe(false);
    expect(filterTitle(acme, directory)).toBe("Acme");
  });

  it("narrows My tasks to the shared tasks assigned to the signed-in person", () => {
    expect(matchesFilter(task({ projectId: "club", assignedToUserId: "me" }), MY_TASKS, directory, "me")).toBe(true);
    expect(matchesFilter(task({ projectId: "club", assignedToUserId: "sam" }), MY_TASKS, directory, "me")).toBe(false);
    expect(matchesFilter(task({ projectId: "club" }), MY_TASKS, directory, "me")).toBe(false);
    expect(matchesFilter(task({}), MY_TASKS, directory, "me")).toBe(false);
  });

  it("matches an Area's tasks whether tagged directly or through their project", () => {
    const pin = { kind: "area", id: "pin" } as const;
    expect(matchesFilter(task({ areaIds: ["pin"] }), pin, directory)).toBe(true);
    expect(matchesFilter(task({ projectId: "maf" }), pin, directory)).toBe(true);
    // A task's own Areas add to its project's (AREAS.md, Tasks): it's in both.
    expect(matchesFilter(task({ projectId: "maf", areaIds: ["home"] }), pin, directory)).toBe(true);
    expect(matchesFilter(task({ projectId: "maf", areaIds: ["home"] }), { kind: "area", id: "home" }, directory)).toBe(true);
    expect(matchesFilter(task({}), pin, directory)).toBe(false);
  });

  it("matches a project's tasks only, and every task with no filter", () => {
    expect(matchesFilter(task({ projectId: "maf" }), { kind: "project", id: "maf" }, directory)).toBe(true);
    expect(matchesFilter(task({ areaIds: ["pin"] }), { kind: "project", id: "maf" }, directory)).toBe(false);
    expect(matchesFilter(task({}), ALL_TASKS, directory)).toBe(true);
  });
});

describe("filterTitle", () => {
  it("names the Area or project, falling back to To-Dos", () => {
    expect(filterTitle({ kind: "project", id: "maf" }, directory)).toBe("MAF engagement");
    expect(filterTitle({ kind: "area", id: "gone" }, directory)).toBe("To-Dos");
    expect(filterTitle(ALL_TASKS, directory)).toBe("To-Dos");
  });
});

describe("isSameFilter", () => {
  it("compares kind and id", () => {
    expect(isSameFilter({ kind: "area", id: "pin" }, { kind: "area", id: "pin" })).toBe(true);
    expect(isSameFilter({ kind: "area", id: "pin" }, { kind: "project", id: "pin" })).toBe(false);
    expect(isSameFilter(ALL_TASKS, ALL_TASKS)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import type { Area, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { ALL_TASKS, MY_TASKS, UNSORTED_TASKS, byMostVisited, filterKey, filterTitle, isAssignedTo, matchesFilter, swipeLists } from "./filters";
import { sortTasks } from "./task-views";

const directory = new TaskDirectory({
  areas: [{ id: "life", name: "Personal" } as Area, { id: "build", name: "Building" } as Area],
  workspaces: [{ id: "pmi", name: "PMI", role: "owner", priorityLevelId: null, areaIds: [] }],
});

describe("swipeable lists", () => {
  it("offer everything, each Workspace, each Area, then Unsorted", () => {
    expect(swipeLists(directory).map(filterKey)).toEqual(["all", "workspace/pmi", "area/build", "area/life", "unsorted"]);
  });

  it("put the most visited first, keeping the rest in place", () => {
    const ordered = byMostVisited(swipeLists(directory), { "area/life": 9, unsorted: 3 });
    expect(ordered.map(filterKey)).toEqual(["area/life", "unsorted", "all", "workspace/pmi", "area/build"]);
  });

  it("show only Unsorted tasks under Unsorted", () => {
    const task = (status: Task["status"]) => ({ status, projectId: null, areaIds: [] }) as unknown as Task;
    expect(matchesFilter(task("Unsorted"), UNSORTED_TASKS, directory)).toBe(true);
    expect(matchesFilter(task("To Do"), UNSORTED_TASKS, directory)).toBe(false);
    expect(filterTitle(UNSORTED_TASKS, directory)).toBe("Unsorted");
    expect(filterTitle(ALL_TASKS, directory)).toBe("To-Dos");
  });
});

describe("My tasks", () => {
  const shared = new TaskDirectory({
    projects: [{ id: "maf", name: "MAF", shared: true, role: "member", workspaceId: "pmi" } as never],
    workspaces: [{ id: "pmi", name: "PMI", role: "staff", priorityLevelId: null, areaIds: [] }],
  });
  const task = (id: string, fields: Partial<Task>) => ({ id, name: id, status: "To Do", projectId: "maf", areaIds: [], assignedToUserId: null, importance: null, ...fields }) as Task;
  const tasks = [
    task("mine-low", { assignedToUserId: "me", importance: 9 }),
    task("theirs-urgent", { assignedToUserId: "sam", importance: 1 }),
    task("nobodys-urgent", { importance: 1 }),
    task("mine-urgent", { assignedToUserId: "me", importance: 2 }),
    task("personal", { projectId: null }),
  ];
  const mine = (userId: string | null) => tasks.filter((each) => matchesFilter(each, MY_TASKS, shared, userId)).map((each) => each.id);

  it("shows only the tasks assigned to the signed-in person", () => {
    expect(mine("me")).toEqual(["mine-low", "mine-urgent"]);
    expect(mine("sam")).toEqual(["theirs-urgent"]);
    expect(mine(null)).toEqual([]);
    expect(isAssignedTo(task("x", { assignedToUserId: "me" }), "me")).toBe(true);
    expect(isAssignedTo(task("x", {}), "me")).toBe(false);
  });

  it("keeps the same tasks whatever the sort, priority included", () => {
    const shown = tasks.filter((each) => matchesFilter(each, MY_TASKS, shared, "me"));
    expect(sortTasks(shown, "priority", shared).map((each) => each.id)).toEqual(["mine-urgent", "mine-low"]);
    for (const sort of ["soonest", "furthest", "newest", "oldest"] as const) {
      expect(sortTasks(shown, sort, shared).map((each) => each.id).sort()).toEqual(["mine-low", "mine-urgent"]);
    }
  });
});

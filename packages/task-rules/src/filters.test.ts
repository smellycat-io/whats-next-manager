import { describe, expect, it } from "vitest";
import type { Area, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { ALL_TASKS, UNSORTED_TASKS, byMostVisited, filterKey, filterTitle, matchesFilter, swipeLists } from "./filters";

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

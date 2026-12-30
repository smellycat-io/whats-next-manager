import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { mergeProjectLoads, projectLoadError } from "./task-loading";

const task = (id: string, projectId: string) => ({ id, projectId }) as Task;

describe("mergeProjectLoads", () => {
  it("takes each loaded Project's tasks, and keeps what a failed one showed before", () => {
    const previous = [task("old-pin", "pin"), task("old-maf", "maf"), task("old-pen", "pen")];
    const results: PromiseSettledResult<Task[]>[] = [
      { status: "fulfilled", value: [task("new-pin", "pin")] },
      { status: "rejected", reason: new Error("Rate exceeded") },
      { status: "fulfilled", value: [] },
    ];
    expect(mergeProjectLoads(["pin", "maf", "pen"], results, previous)).toEqual({
      tasks: [task("new-pin", "pin"), task("old-maf", "maf")],
      failed: ["maf"],
    });
  });

  it("is empty for a failed Project that never loaded", () => {
    expect(mergeProjectLoads(["pin"], [{ status: "rejected", reason: new Error("boom") }], [])).toEqual({ tasks: [], failed: ["pin"] });
  });
});

describe("projectLoadError", () => {
  it("says how many Projects didn't load, or nothing", () => {
    expect(projectLoadError([])).toBeNull();
    expect(projectLoadError(["maf"])).toBe("Couldn't load the tasks of one shared Project; trying again in 15 seconds.");
    expect(projectLoadError(["maf", "pen"])).toBe("Couldn't load the tasks of 2 shared Projects; trying again in 15 seconds.");
  });
});

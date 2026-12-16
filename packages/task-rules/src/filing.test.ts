import { describe, expect, it } from "vitest";
import type { Area, Project, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { moveTargets, moveTo, tasksToCheck } from "./filing";

const task = (fields: Partial<Task>) => ({ projectId: null, areaIds: [], completed: false, filingReason: null, ...fields }) as Task;

describe("filing checks", () => {
  it("ask about open tasks the dispatcher filed and nobody has answered", () => {
    const tasks = [task({ id: "a", filingReason: "names PEN" }), task({ id: "b" }), task({ id: "c", filingReason: "x", completed: true })];
    expect(tasksToCheck(tasks).map((t) => t.id)).toEqual(["a"]);
  });

  it("offer the user's own projects, then Areas, and move to exactly one", () => {
    const directory = new TaskDirectory({
      areas: [{ id: "life", name: "Personal" } as Area],
      projects: [{ id: "pen", name: "PEN", shared: false } as Project, { id: "club", name: "Club", shared: true } as Project],
    });
    expect(moveTargets(directory)).toEqual([
      { kind: "project", id: "pen", name: "PEN" },
      { kind: "area", id: "life", name: "Personal" },
    ]);
    expect(moveTo({ kind: "project", id: "pen" })).toEqual({ projectId: "pen", areaIds: [] });
    expect(moveTo({ kind: "area", id: "life" })).toEqual({ projectId: null, areaIds: ["life"] });
  });
});

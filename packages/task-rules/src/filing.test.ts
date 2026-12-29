import { describe, expect, it } from "vitest";
import type { Area, Project, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { areaChoices, moveTargets, moveTo, tasksToCheck, toggledArea } from "./filing";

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

describe("a task's Areas (AREAS.md, Tasks)", () => {
  // Made-up sample spaces: Legal and My MBA Areas, a Divorce project under Legal, and a shared Club project.
  const directory = new TaskDirectory({
    areas: [{ id: "legal", name: "Legal" } as Area, { id: "mba", name: "My MBA" } as Area],
    projects: [{ id: "divorce", name: "Divorce", shared: false, areaIds: ["legal"] } as Project, { id: "club", name: "Club", shared: true, role: "owner", areaIds: [] } as unknown as Project],
  });

  it("offers every Area, its project's ticked and fixed, its own ticked", () => {
    expect(areaChoices(task({ projectId: "divorce", areaIds: ["mba"] }), directory)).toEqual([
      { id: "legal", name: "Legal", on: true, from: "Divorce" },
      { id: "mba", name: "My MBA", on: true, from: null },
    ]);
    expect(directory.areaNames(task({ projectId: "divorce", areaIds: ["mba"] }))).toEqual(["Legal", "My MBA"]);
  });

  it("isn't offered on a shared project's task", () => {
    expect(areaChoices(task({ projectId: "club" }), directory)).toEqual([]);
  });

  it("ticks and unticks the task's own Areas", () => {
    expect(toggledArea(task({ areaIds: ["legal"] }), "mba")).toEqual({ areaIds: ["legal", "mba"] });
    expect(toggledArea(task({ areaIds: ["legal", "mba"] }), "legal")).toEqual({ areaIds: ["mba"] });
  });
});

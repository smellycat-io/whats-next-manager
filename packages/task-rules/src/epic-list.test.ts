import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { groupByEpic, notInAnEpic, sortEpicRows } from "./epic-list";
import type { EpicSummary } from "./epics";

const summary = (done: number, total: number, waiting = false) => ({ progress: { done, total }, next: null, waiting: waiting ? ({} as EpicSummary["waiting"]) : null, canClose: false }) as EpicSummary;
const task = (id: string, epicId: string | null, completed = false) => ({ id, name: id, epicId, completed }) as Task;

describe("the Epics side (LIST.md, The Epics side)", () => {
  const rows = [
    { id: "a", summary: summary(1, 4) },
    { id: "b", summary: summary(3, 4, true) },
    { id: "c", summary: summary(0, 0, true) },
  ];

  it("sorts by our order, waiting first, or closest to done, ties in our order", () => {
    expect(sortEpicRows(rows, "order").map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(sortEpicRows(rows, "waiting").map((row) => row.id)).toEqual(["b", "c", "a"]);
    expect(sortEpicRows(rows, "done").map((row) => row.id)).toEqual(["b", "a", "c"]);
  });

  it("counts the open tasks in no epic", () => {
    expect(notInAnEpic([task("x", null), task("y", "e"), task("z", null, true)]).map((each) => each.id)).toEqual(["x"]);
  });
});

describe("Group by Epic", () => {
  it("groups in the epics' order, then Not in an epic, leaving out empty ones", () => {
    const groups = groupByEpic([task("1", "e2"), task("2", null), task("3", "e1"), task("4", "gone")], [
      { id: "e1", name: "First" },
      { id: "e2", name: "Second" },
      { id: "e3", name: "Empty" },
    ]);
    expect(groups.map((group) => [group.name, group.tasks.map((each) => each.id)])).toEqual([
      ["First", ["3"]],
      ["Second", ["1"]],
      ["Not in a mini-project", ["2", "4"]],
    ]);
  });
});

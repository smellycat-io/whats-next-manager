import { describe, expect, it } from "vitest";
import { followsManualOrder, placeTask, withManualOrder } from "./ordering";

const tasks = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (list: { id: string }[]) => list.map((task) => task.id);

describe("a person's own order", () => {
  it("beats the default order for the tasks it places, which keep the default's slots", () => {
    // Default order a b c d; the person put d before b.
    expect(ids(withManualOrder(tasks("a", "b", "c", "d"), ["d", "b"]))).toEqual(["a", "d", "c", "b"]);
    expect(ids(withManualOrder(tasks("a", "b", "c"), ["c", "b", "a"]))).toEqual(["c", "b", "a"]);
  });

  it("leaves tasks without a place, and new ones, in their default place; gone ones drop out", () => {
    expect(ids(withManualOrder(tasks("new", "a", "b"), ["b", "gone", "a"]))).toEqual(["new", "b", "a"]);
    expect(ids(withManualOrder(tasks("a", "b"), undefined))).toEqual(["a", "b"]);
    expect(ids(withManualOrder(tasks("a", "b"), []))).toEqual(["a", "b"]);
  });

  it("places a dragged task before or after another, or last, and the result reads back as dragged", () => {
    const shown = ["a", "b", "c", "d"];
    expect(placeTask(shown, "d", { before: "b" })).toEqual(["a", "d", "b", "c"]);
    expect(placeTask(shown, "a", { after: "c" })).toEqual(["b", "c", "a", "d"]);
    expect(placeTask(shown, "b", null)).toEqual(["a", "c", "d", "b"]);
    expect(placeTask(shown, "b", { before: "missing" })).toEqual(["a", "c", "d", "b"]);
    const order = placeTask(shown, "d", { before: "a" });
    expect(ids(withManualOrder(tasks(...shown), order))).toEqual(["d", "a", "b", "c"]);
  });

  it("applies only on the default sort, and never when grouped by person", () => {
    expect([followsManualOrder("priority", "project"), followsManualOrder("priority", null), followsManualOrder("priority", "person"), followsManualOrder("deadline", "project")]).toEqual([true, true, false, false]);
  });
});

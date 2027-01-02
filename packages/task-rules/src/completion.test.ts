import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { marksDone, undoDone, undoOfferFor } from "./completion";

const task = (id: string, fields: Partial<Task> = {}) => ({ id, name: id, status: "To Do", completed: false, completedAt: null, updatedAt: null, ...fields }) as Task;

describe("marksDone", () => {
  it("is true only when an open task is marked done", () => {
    expect(marksDone(task("a"), { status: "Done", completed: true })).toBe(true);
    expect(marksDone(task("a", { completed: true }), { completed: true })).toBe(false);
    expect(marksDone(task("a"), { status: "In Progress", completed: false })).toBe(false);
    expect(marksDone(task("a"), { importance: 3 })).toBe(false);
  });
});

describe("undoDone", () => {
  it("puts back the status it had and reopens it, leaving priority alone", () => {
    expect(undoDone(task("a", { status: "In Progress", importance: 2 }))).toEqual({ status: "In Progress", completed: false });
    expect(undoDone(task("a", { status: "Backlog" }))).toEqual({ status: "Backlog", completed: false });
  });
});


describe("undoOfferFor", () => {
  it("undoes a status change that brought a task into a planned sprint: place, status and the Lead it got", () => {
    const before = task("a", { status: "Backlog", place: "backlog", assignedToUserId: null });
    const after = task("a", { status: "In Progress", place: "sprint:2026-12-28", assignedToUserId: "me" });
    expect(undoOfferFor(before, { status: "In Progress" }, after)).toMatchObject({
      text: "Added to the sprint",
      undo: { place: "backlog", status: "Backlog", assignedToUserId: null },
    });
    expect(undoOfferFor(before, { status: "Backlog" }, before)).toBeNull();
  });

  it("offers a task just marked done back as it was", () => {
    expect(undoOfferFor(task("a", { status: "In Progress" }), { status: "Done", completed: true })).toMatchObject({ text: "Done", undo: { status: "In Progress", completed: false } });
  });

  it("offers an answered open question back to its place", () => {
    const asked = task("a", { place: "questions:2026-12-28", status: "Backlog" });
    expect(undoOfferFor(asked, { place: "sprint:2026-12-28" })).toMatchObject({ text: "Added to the sprint", undo: { place: "questions:2026-12-28" } });
    expect(undoOfferFor(asked, { place: "sprint-backlog:2026-12-28" })?.text).toBe('Moved to "If we can get to it"');
  });

  it("offers a rolled-over open question back to the sprint it rolled over from, so it still says so", () => {
    const rolled = task("a", { place: "questions:2027-01-11", status: "Backlog", rolledOverFrom: "2026-12-28" });
    expect(undoOfferFor(rolled, { place: "sprint:2027-01-11" })).toMatchObject({ text: "Added to the sprint", undo: { place: "sprint:2026-12-28" } });
  });

  it("offers nothing for other changes", () => {
    expect(undoOfferFor(task("a"), { importance: 3 })).toBeNull();
    expect(undoOfferFor(task("a", { place: "backlog" }), { place: "backlog" })).toBeNull();
  });
});

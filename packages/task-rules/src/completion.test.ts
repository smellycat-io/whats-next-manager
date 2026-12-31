import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { doneToday, marksDone, undoDone } from "./completion";

const task = (id: string, fields: Partial<Task> = {}) => ({ id, name: id, status: "To Do", completed: false, completedAt: null, updatedAt: null, ...fields }) as Task;

// Noon on Dec 30, on this machine's own clock.
const NOW = new Date(2026, 11, 30, 12, 0);
const at = (hour: number, day = 30) => new Date(2026, 11, day, hour, 0).toISOString();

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

describe("doneToday", () => {
  it("lists tasks finished today, most recent first", () => {
    const tasks = [
      task("morning", { completed: true, status: "Done", completedAt: at(9) }),
      task("open"),
      task("yesterday", { completed: true, status: "Done", completedAt: at(15, 29) }),
      task("just now", { completed: true, status: "Done", completedAt: at(11) }),
    ];
    expect(doneToday(tasks, NOW).map((each) => each.id)).toEqual(["just now", "morning"]);
  });

  it("goes by this device's day, not UTC's", () => {
    const lateTonight = task("late", { completed: true, status: "Done", completedAt: at(23) });
    const earlyToday = task("early", { completed: true, status: "Done", completedAt: at(0) });
    expect(doneToday([lateTonight, earlyToday], NOW).map((each) => each.id)).toEqual(["late", "early"]);
  });

  it("leaves out a task done long ago and only edited today", () => {
    expect(doneToday([task("old", { completed: true, status: "Done", completedAt: null, updatedAt: at(10) })], NOW)).toEqual([]);
  });

  it("leaves out a task reopened today", () => {
    expect(doneToday([task("reopened", { completed: false, completedAt: null, updatedAt: at(10) })], NOW)).toEqual([]);
  });
});

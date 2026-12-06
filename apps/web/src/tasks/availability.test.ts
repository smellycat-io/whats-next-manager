import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { isWaiting, localToday, waitingLookup } from "./availability";

function task(id: string, fields: Partial<Task> = {}): Task {
  return { id, name: id, startDate: null, blockedByTaskIds: [], completed: false, ...fields } as Task;
}

describe("waitingLookup", () => {
  const venue = task("venue");
  const budget = task("budget", { completed: true });
  const waitingOn = waitingLookup([venue, budget], "2026-12-05");

  it("waits on a start date still ahead, not one that has come", () => {
    expect(waitingOn(task("t", { startDate: "2026-12-06" })).startsOn).toBe("2026-12-06");
    expect(isWaiting(waitingOn(task("t", { startDate: "2026-12-05" })))).toBe(false);
  });

  it("waits on blockers that aren't done, ignoring done and deleted ones", () => {
    const waiting = waitingOn(task("t", { blockedByTaskIds: ["venue", "budget", "gone"] }));
    expect(waiting.blockers.map((blocker) => blocker.id)).toEqual(["venue"]);
    expect(isWaiting(waiting)).toBe(true);
  });

  it("never counts a done task as waiting", () => {
    expect(isWaiting(waitingOn(task("t", { completed: true, startDate: "2027-01-01", blockedByTaskIds: ["venue"] })))).toBe(false);
  });
});

describe("localToday", () => {
  it("is the local calendar date", () => {
    expect(localToday(new Date(2026, 0, 9, 23, 30))).toBe("2026-01-09");
  });
});

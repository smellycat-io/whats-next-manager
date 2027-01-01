import { afterEach, describe, expect, it } from "vitest";
import type { TaskStatus } from "life-dashboard-shared-types";
import { localToday } from "./availability";
import { type PlaceDays, type PlacedTask, isPlaceOn, parsePlace, placeAfter, placeForNew, placeNow, placeShows, readTask, rolledOverFrom, sprintForDeadline } from "./places";

// PMI's calendar: sprint 1 is December 28 to January 10, sprint 2 January 11
// to 24, sprint 3 January 25 to February 7; Q1 2027 has no plan.
const PMI = "2026-12-28";
const on = (today: string, more: Partial<PlaceDays> = {}): PlaceDays => ({ anchor: PMI, today, ...more });
const task = (fields: Partial<PlacedTask> = {}): PlacedTask => ({ status: "Backlog", deadline: null, completed: false, place: null, ...fields });
const reads = (placed: PlacedTask, days: PlaceDays) => readTask(placed, days);

describe("a task's place", () => {
  it("is stored as one string, on a real sprint or quarter start", () => {
    expect(parsePlace("sprint:2027-01-11")).toEqual({ kind: "sprint", start: "2027-01-11" });
    expect(parsePlace("backlog")).toEqual({ kind: "backlog", start: null });
    expect(parsePlace("somewhere:2027-01-11")).toBeNull();
    expect(isPlaceOn(PMI, { kind: "sprint", start: "2027-01-11" })).toBe(true);
    expect(isPlaceOn(PMI, { kind: "sprint", start: "2027-01-12" })).toBe(false);
    expect(isPlaceOn(PMI, { kind: "quarter", start: "2026-12-28" })).toBe(true);
    expect(isPlaceOn(PMI, { kind: "quarter", start: "2027-01-11" })).toBe(false);
  });
});

describe("a task with no place yet (LIST.md, Existing tasks), first rule that fits", () => {
  const today = on("2027-01-05");
  const first = (fields: Partial<PlacedTask>) => placeForNew(task(fields), today);

  it("puts In Progress in this sprint whatever its deadline, still In Progress", () => {
    expect(first({ status: "In Progress", deadline: "2027-03-01" })).toEqual({ place: "sprint:2026-12-28", status: "In Progress" });
  });

  it("puts one with a deadline in the deadline's sprint as To Do, an overdue one in this sprint", () => {
    expect(first({ deadline: "2027-01-20" })).toEqual({ place: "sprint:2027-01-11", status: "To Do" });
    expect(first({ status: "Unsorted", deadline: "2027-01-08" })).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(first({ deadline: "2026-12-01" })).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
  });

  it("sends one due after the next sprint to the Backlog, as Backlog, even if it was To Do", () => {
    const later = first({ status: "To Do", deadline: "2027-02-01" });
    expect(later.status).toBe("Backlog");
    expect(placeNow(task({ ...later, deadline: "2027-02-01" }), today)).toEqual({ kind: "backlog", start: null });
  });

  it("puts To Do with no deadline in this sprint, and everything else in the Backlog, Unsorted kept", () => {
    expect(first({ status: "To Do" })).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(first({})).toEqual({ place: "backlog", status: "Backlog" });
    expect(first({ status: "Unsorted" })).toEqual({ place: "backlog", status: "Unsorted" });
  });

  it("reads a task saved before places the same way, without a save", () => {
    expect(reads(task({ status: "To Do" }), today)).toMatchObject({ place: "sprint:2026-12-28", status: "To Do" });
  });
});

describe("a task due after the next sprint, while the quarter has no plan", () => {
  const stored = task({ place: "sprint:2027-01-25", status: "Backlog", deadline: "2027-01-30" });

  it("is in the Backlog, as Backlog, until its sprint is the next one", () => {
    expect(reads(stored, on("2027-01-05"))).toMatchObject({ place: "backlog", status: "Backlog" });
    expect(reads(stored, on("2027-01-11"))).toMatchObject({ place: "sprint:2027-01-25", status: "To Do" });
  });

  it("shows in its sprint once the quarter is planned", () => {
    expect(reads(stored, on("2027-01-05", { plannedQuarters: new Set([PMI]) }))).toMatchObject({ place: "sprint:2027-01-25" });
  });
});

describe("when a sprint ends (LIST.md), worked out as tasks are read", () => {
  const inSprint1 = (fields: Partial<PlacedTask>) => task({ place: "sprint:2026-12-28", status: "To Do", ...fields });

  it("moves its unfinished tasks to the next sprint's backlog, as Backlog, even In Progress", () => {
    expect(reads(inSprint1({ status: "In Progress" }), on("2027-01-11"))).toMatchObject({ place: "sprint-backlog:2027-01-11", status: "Backlog", rolledOverFrom: "2026-12-28" });
  });

  it("moves one due in the new sprint to its open questions instead", () => {
    expect(reads(inSprint1({ deadline: "2027-01-15" }), on("2027-01-11"))).toMatchObject({ place: "questions:2027-01-11", status: "Backlog" });
  });

  it("moves its backlog's tasks too, and leaves done tasks and the Backlog alone", () => {
    expect(reads(task({ place: "sprint-backlog:2026-12-28" }), on("2027-01-11")).place).toBe("sprint-backlog:2027-01-11");
    expect(rolledOverFrom(inSprint1({ completed: true, status: "Done" }), on("2027-01-11"))).toBeNull();
    expect(reads(inSprint1({ completed: true, status: "Done" }), on("2027-01-11")).status).toBe("Done");
    expect(reads(task({ place: "backlog" }), on("2027-01-11")).rolledOverFrom).toBeNull();
  });

  it("hasn't happened yet on its last day", () => {
    expect(reads(inSprint1({ status: "In Progress" }), on("2027-01-10"))).toMatchObject({ place: "sprint:2026-12-28", status: "In Progress", rolledOverFrom: null });
  });
});

describe("the day is the person's own (LIST.md)", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });

  it("keeps a sprint running at 6 pm in Salt Lake City on its last day, though UTC has moved on", () => {
    process.env.TZ = "America/Denver";
    const sixPm = new Date("2027-01-10T18:00:00-07:00");
    expect(sixPm.toISOString().slice(0, 10)).toBe("2027-01-11");
    const today = localToday(sixPm);
    expect(today).toBe("2027-01-10");
    expect(reads(task({ place: "sprint:2026-12-28", status: "In Progress" }), on(today))).toMatchObject({ place: "sprint:2026-12-28", status: "In Progress" });
  });
});

describe("a deadline (LIST.md, Deadlines)", () => {
  const today = on("2027-01-05");
  const change = (from: Partial<PlacedTask>, deadline: string | null, days = today) => placeAfter(task(from), { deadline }, days);

  it("puts a task in its sprint, as To Do, when the sprint isn't planned", () => {
    expect(change({ place: "backlog" }, "2027-01-20")).toEqual({ place: "sprint:2027-01-11", status: "To Do" });
  });

  it("puts it in a planned sprint's open questions, as Backlog", () => {
    expect(change({ place: "backlog" }, "2027-01-20", on("2027-01-05", { plannedSprints: new Set(["2027-01-11"]) }))).toEqual({ place: "questions:2027-01-11", status: "Backlog" });
  });

  it("leaves an In Progress task in this sprint, still In Progress", () => {
    expect(change({ place: "sprint:2026-12-28", status: "In Progress" }, "2027-01-20")).toEqual({ place: "sprint:2026-12-28", status: "In Progress" });
  });

  it("doesn't move a task already in that sprint, or raise a question there", () => {
    const planned = on("2027-01-05", { plannedSprints: new Set(["2027-01-11"]) });
    expect(change({ place: "sprint:2027-01-11", status: "To Do", deadline: "2027-01-12" }, "2027-01-22", planned)).toEqual({ place: "sprint:2027-01-11", status: "To Do" });
  });

  it("sends a To Do task due after the next sprint to the Backlog, as Backlog", () => {
    expect(change({ place: "sprint:2026-12-28", status: "To Do" }, "2027-02-03")).toEqual({ place: "sprint:2027-01-25", status: "Backlog" });
  });

  it("puts an overdue one in this sprint, and one in a planning week in the sprint before", () => {
    expect(change({ place: "backlog" }, "2026-12-20")).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(sprintForDeadline(today, "2027-03-25").start).toBe("2027-03-08");
  });

  it("taken off, leaves the task where it is", () => {
    expect(change({ place: "sprint:2027-01-11", status: "To Do", deadline: "2027-01-12" }, null)).toBeNull();
  });
});

describe("a status changed anywhere (LIST.md, Moving a task)", () => {
  const today = on("2027-01-05");
  const set = (from: Partial<PlacedTask>, status: TaskStatus) => placeAfter(task(from), { status }, today);

  it("In Progress puts the task in this sprint", () => {
    expect(set({ place: "backlog" }, "In Progress")).toEqual({ place: "sprint:2026-12-28", status: "In Progress" });
    expect(set({ place: "sprint:2027-01-11", status: "To Do" }, "In Progress")).toEqual({ place: "sprint:2026-12-28", status: "In Progress" });
  });

  it("To Do puts it in this sprint, unless it's already in a later one", () => {
    expect(set({ place: "backlog" }, "To Do")).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(set({ place: "sprint-backlog:2027-01-11" }, "To Do")).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(set({ place: "sprint:2027-01-11", status: "In Progress" }, "To Do")).toEqual({ place: "sprint:2027-01-11", status: "To Do" });
    expect(set({ place: "questions:2027-01-11" }, "To Do")).toEqual({ place: "sprint:2027-01-11", status: "To Do" });
  });

  it("Backlog moves it to its sprint's backlog, and leaves a task already in a backlog", () => {
    expect(set({ place: "sprint:2026-12-28", status: "To Do" }, "Backlog")).toEqual({ place: "sprint-backlog:2026-12-28", status: "Backlog" });
    expect(set({ place: "backlog", status: "Unsorted" }, "Backlog")).toEqual({ place: "backlog", status: "Backlog" });
  });

  it("Unsorted moves it out of a sprint like Backlog, and stays Unsorted", () => {
    expect(set({ place: "sprint:2026-12-28", status: "To Do" }, "Unsorted")).toEqual({ place: "sprint-backlog:2026-12-28", status: "Unsorted" });
  });

  it("Done leaves it where it is, and reopening places it again", () => {
    expect(set({ place: "sprint:2026-12-28", status: "To Do" }, "Done")).toBeNull();
    expect(placeAfter(task({ place: "backlog" }), { completed: true }, today)).toBeNull();
    expect(set({ place: "sprint-backlog:2026-12-28", status: "Done", completed: true }, "To Do")).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
  });

  it("the same status again, or a change to anything else, moves nothing", () => {
    expect(set({ place: "sprint:2026-12-28", status: "To Do" }, "To Do")).toBeNull();
    expect(placeAfter(task({ place: "sprint:2026-12-28", status: "To Do" }), {}, today)).toBeNull();
  });

  it("a status set with a deadline goes after it", () => {
    expect(placeAfter(task({ place: "backlog" }), { deadline: "2027-01-20", status: "Backlog" }, today)).toEqual({ place: "sprint-backlog:2027-01-11", status: "Backlog" });
    expect(placeAfter(task({ place: "backlog" }), { deadline: "2027-03-01", status: "In Progress" }, today)).toEqual({ place: "sprint:2026-12-28", status: "In Progress" });
  });
});

describe("a place chosen for a task (LIST.md, Open questions in a sprint)", () => {
  const today = on("2027-01-05");
  const question = task({ place: "questions:2026-12-28", deadline: "2027-01-08" });

  it("is where it goes, with the status the place gives", () => {
    expect(placeAfter(question, { place: "sprint:2026-12-28" }, today)).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(placeAfter(question, { place: "sprint-backlog:2026-12-28" }, today)).toEqual({ place: "sprint-backlog:2026-12-28", status: "Backlog" });
    expect(placeAfter(task({ place: "sprint:2026-12-28", status: "In Progress" }), { place: "sprint:2027-01-11" }, today)).toEqual({ place: "sprint:2027-01-11", status: "In Progress" });
  });

  it("can be put back, as Undo does", () => {
    expect(placeAfter(task({ place: "sprint:2026-12-28", status: "To Do" }), { place: "questions:2026-12-28" }, today)).toEqual({ place: "questions:2026-12-28", status: "Backlog" });
  });

  it("puts a rolled-over task back where it rolled over from, as Undo does, so it says the same again", () => {
    const later = on("2027-01-12");
    const rolled = task({ place: "sprint:2026-12-28", status: "To Do", deadline: "2027-01-15" });
    expect(readTask(rolled, later)).toMatchObject({ place: "questions:2027-01-11", status: "Backlog", rolledOverFrom: "2026-12-28" });
    const added = { ...rolled, ...placeAfter(rolled, { place: "sprint:2027-01-11" }, later) };
    expect(readTask(added, later).rolledOverFrom).toBeNull();
    // The ended sprint itself is a place Undo can save.
    expect(placeShows({ kind: "sprint", start: "2026-12-28" }, later)).toBe(true);
    const undone = { ...added, ...placeAfter(added, { place: "sprint:2026-12-28" }, later) };
    expect(undone).toMatchObject({ place: "sprint:2026-12-28", status: "Backlog" });
    expect(readTask(undone, later)).toMatchObject({ place: "questions:2027-01-11", status: "Backlog", rolledOverFrom: "2026-12-28" });
  });

  it("must be one the List shows today", () => {
    expect(placeShows({ kind: "sprint", start: "2026-12-28" }, today)).toBe(true);
    expect(placeShows({ kind: "sprint-backlog", start: "2027-01-11" }, today)).toBe(true);
    expect(placeShows({ kind: "backlog", start: null }, today)).toBe(true);
    // An ended sprint's backlog or questions, past the next sprint in an unplanned quarter, not a sprint start, or an unplanned quarter.
    expect(placeShows({ kind: "sprint-backlog", start: "2026-12-28" }, on("2027-01-12"))).toBe(false);
    expect(placeShows({ kind: "questions", start: "2026-12-28" }, on("2027-01-12"))).toBe(false);
    expect(placeShows({ kind: "sprint", start: "2027-01-25" }, today)).toBe(false);
    expect(placeShows({ kind: "sprint", start: "2027-01-12" }, today)).toBe(false);
    expect(placeShows({ kind: "quarter", start: "2026-12-28" }, today)).toBe(false);
    expect(placeShows({ kind: "quarter", start: "2026-12-28" }, on("2027-01-05", { plannedQuarters: new Set(["2026-12-28"]) }))).toBe(true);
    expect(placeShows({ kind: "sprint", start: "2027-01-25" }, on("2027-01-05", { plannedQuarters: new Set(["2026-12-28"]) }))).toBe(true);
  });
});

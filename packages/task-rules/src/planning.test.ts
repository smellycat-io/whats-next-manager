import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { deadlineIntoSprint, isReviewed, pickFrom, plannableSprints, plannedEarly, planningDay, takeOutOf, reviewedCount, rollOverChoices, rollOverTasks } from "./planning";
import { type PlaceDays, placeNow } from "./places";
import { sprintLayout } from "./sprint-list";

// PMI's calendar: sprint 1 is December 28 to January 10, sprint 2 January 11 to 24.
const PMI = "2026-12-28";
const days = (today: string, more: Partial<PlaceDays> = {}): PlaceDays => ({ anchor: PMI, today, ...more });
const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, name: id, status: "Backlog", completed: false, createdAt: `2026-12-0${id.length}`, deadline: null, place: "backlog", rolledOverFrom: null, reviewedFor: null, ...fields }) as Task;

describe("which sprints can be planned (SPRINT-PLANNING.md, Starting)", () => {
  it("this one until it's planned, and the next one only in this one's last week", () => {
    expect(plannableSprints(days("2027-01-03"))).toEqual(["2026-12-28"]);
    expect(plannableSprints(days("2027-01-04"))).toEqual(["2026-12-28", "2027-01-11"]);
    expect(plannableSprints(days("2027-01-05", { plannedSprints: new Set(["2026-12-28"]) }))).toEqual(["2027-01-11"]);
  });

  it("knows a sprint planned before it started", () => {
    expect(plannedEarly("2027-01-08", "2027-01-11")).toBe(true);
    expect(plannedEarly("2027-01-11", "2027-01-11")).toBe(false);
    expect(plannedEarly(null, "2027-01-11")).toBe(false);
  });

  it("goes by the planner's own day: 6 pm in Salt Lake City on the last day is still early", () => {
    // January 10, 6 pm MST is January 11, 1 am UTC.
    const saved = { plannedOn: "2027-01-10", plannedAt: "2027-01-11T01:00:00.000Z" };
    expect(plannedEarly(planningDay(saved), "2027-01-11")).toBe(true);
    expect(planningDay({ plannedOn: null, plannedAt: "2027-01-08T10:00:00Z" })).toBe("2027-01-08");
  });

  it("puts what rolls over into a sprint planned early in its open questions, not its backlog", () => {
    const left = { place: "sprint:2026-12-28", status: "To Do" as const, deadline: null, completed: false };
    expect(placeNow(left, days("2027-01-12"))).toEqual({ kind: "sprint-backlog", start: "2027-01-11" });
    expect(placeNow(left, days("2027-01-12", { plannedEarly: new Set(["2027-01-11"]) }))).toEqual({ kind: "questions", start: "2027-01-11" });
  });
});

describe("the steps (SPRINT-PLANNING.md, The steps)", () => {
  const today = days("2027-01-12");
  const rolled = task("rolled", { place: "sprint-backlog:2027-01-11", rolledOverFrom: "2026-12-28" });
  const due = task("due", { place: "questions:2027-01-11", rolledOverFrom: "2026-12-28", deadline: "2027-01-05" });
  const waiting = task("waiting", { place: "sprint-backlog:2027-01-11" });
  const later = task("later");
  const layout = sprintLayout([rolled, due, waiting, later], today);

  it("rolls over the open questions and the rolled-over backlog, into the sprint, its backlog or the Backlog", () => {
    expect(rollOverTasks(layout, "2027-01-11")).toEqual({ tasks: [due, rolled], forInformation: false });
    expect(rollOverChoices(layout, "2027-01-11").map((choice) => choice.label)).toEqual(["This sprint", "If we can get to it", "Backlog"]);
  });

  it("lists this sprint's open tasks for information while planning the next one early", () => {
    const early = sprintLayout([task("doing", { place: "sprint:2026-12-28", status: "To Do" })], days("2027-01-05"));
    expect(rollOverTasks(early, "2027-01-11")).toMatchObject({ tasks: [{ id: "doing" }], forInformation: true });
  });

  it("gives a task past its deadline the sprint's last day as it goes in", () => {
    expect(deadlineIntoSprint(due, { start: "2027-01-11", end: "2027-01-24" })).toBe("2027-01-24");
    expect(deadlineIntoSprint(task("x", { deadline: "2027-01-20" }), { start: "2027-01-11", end: "2027-01-24" })).toBeUndefined();
  });

  it("picks from the sprint's backlog, then the Backlog while the quarter has no plan", () => {
    expect(pickFrom(layout, "2027-01-11")).toEqual({ sprintBacklog: [rolled, waiting], later: [later], laterLabel: "Backlog" });
  });

  it("marks a task reviewed for one sprint only", () => {
    const seen = task("seen", { reviewedFor: "2027-01-11" });
    expect(isReviewed(seen, "2027-01-11")).toBe(true);
    expect(isReviewed(seen, "2027-01-25")).toBe(false);
    expect(reviewedCount([seen, later], "2027-01-11")).toBe("1 of 2 reviewed");
  });
});

describe("Take out (SPRINT-PLANNING.md, Pick tasks)", () => {
  it("sends a task to the sprint's own backlog and keeps its deadline", () => {
    expect(takeOutOf("2027-01-11")).toEqual({ place: "sprint-backlog:2027-01-11", answer: "keep" });
  });
});

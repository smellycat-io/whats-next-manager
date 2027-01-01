import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { sprintLeads, sprintPlan } from "./dashboard";
import { inSprint } from "./places";
import { TaskDirectory } from "./directory";
import { DEFAULT_SPRINT_ANCHOR, currentSprint, daysOfSprint, isSprintStart, quarterOf, sprintAnchorOf, sprintGoalText, sprintPeriodOn } from "./sprints";

// PMI's anchor: Monday, December 28, 2026.
const PMI = "2026-12-28";

describe("a Workspace's sprint calendar", () => {
  it("runs two-week sprints from the anchor, across the new year", () => {
    expect(sprintPeriodOn(PMI, "2026-12-28")).toMatchObject({ kind: "sprint", number: 1, start: "2026-12-28", end: "2027-01-10" });
    expect(sprintPeriodOn(PMI, "2027-01-01")).toMatchObject({ number: 1, start: "2026-12-28", end: "2027-01-10" });
    expect(sprintPeriodOn(PMI, "2027-01-10")).toMatchObject({ number: 1 });
    expect(sprintPeriodOn(PMI, "2027-01-11")).toMatchObject({ number: 2, start: "2027-01-11", end: "2027-01-24" });
  });

  it("makes a quarter of six sprints and a planning week, 13 weeks", () => {
    const q1 = quarterOf(PMI, "2027-02-14");
    expect(q1.label).toBe("Q1 2027");
    expect(q1.sprints.map((sprint) => `${sprint.start}..${sprint.end}`)).toEqual([
      "2026-12-28..2027-01-10",
      "2027-01-11..2027-01-24",
      "2027-01-25..2027-02-07",
      "2027-02-08..2027-02-21",
      "2027-02-22..2027-03-07",
      "2027-03-08..2027-03-21",
    ]);
    expect(q1.planning).toMatchObject({ start: "2027-03-22", end: "2027-03-28" });
    expect(q1).toMatchObject({ start: "2026-12-28", end: "2027-03-28" });
  });

  it("knows the planning week, and the quarter after it", () => {
    expect(sprintPeriodOn(PMI, "2027-03-25")).toMatchObject({ kind: "planning", start: "2027-03-22", end: "2027-03-28" });
    expect(sprintPeriodOn(PMI, "2027-03-29")).toMatchObject({ kind: "sprint", number: 1, quarter: { index: 1, label: "Q2 2027" } });
  });

  it("names quarters Q1 to Q4 and starts over, in the year each ends", () => {
    expect(quarterOf(PMI, "2027-12-20").label).toBe("Q4 2027");
    expect(quarterOf(PMI, "2027-12-27").label).toBe("Q1 2028");
    expect(quarterOf(PMI, "2027-12-27").sprints[0]).toMatchObject({ start: "2027-12-27", end: "2028-01-09" });
  });

  it("goes back before the anchor too", () => {
    expect(sprintPeriodOn(PMI, "2026-12-27")).toMatchObject({ kind: "planning", start: "2026-12-21", end: "2026-12-27", quarter: { index: -1, label: "Q4 2026" } });
  });

  it("shows the coming sprint during a planning week", () => {
    expect(currentSprint(PMI, "2027-01-05")).toEqual({ sprint: expect.objectContaining({ start: "2026-12-28" }), planning: null });
    expect(currentSprint(PMI, "2027-03-24")).toEqual({ sprint: expect.objectContaining({ start: "2027-03-29", number: 1 }), planning: expect.objectContaining({ start: "2027-03-22" }) });
  });

  it("takes goals only on a sprint's first day, and Mondays as anchors", () => {
    expect(isSprintStart(PMI, "2027-01-11")).toBe(true);
    expect(isSprintStart(PMI, "2027-01-12")).toBe(false);
    expect(isSprintStart(PMI, "2027-03-22")).toBe(false);
  });

  it("uses the shared default anchor until a Workspace has its own", () => {
    expect(DEFAULT_SPRINT_ANCHOR).toBe(PMI);
    expect(sprintAnchorOf({ sprintAnchor: null })).toBe(PMI);
    expect(sprintAnchorOf({ sprintAnchor: "2027-01-04" })).toBe("2027-01-04");
  });

  it("lists a sprint's 14 days and keeps a goal to one trimmed line", () => {
    expect(daysOfSprint({ start: PMI })).toHaveLength(14);
    expect(daysOfSprint({ start: PMI }).at(-1)).toBe("2027-01-10");
    expect(sprintGoalText("  Ship the\nboard pack ")).toBe("Ship the board pack");
    expect(sprintGoalText("   ")).toBeNull();
  });
});

const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, name: id, projectId: "maf", areaIds: [], status: "Backlog", completed: false, deadline: null, importance: null, priorityLevelId: null, assignedToUserId: null, createdAt: null, ...fields }) as Task;

describe("what's in a sprint", () => {
  const sprint = { start: "2027-01-11", end: "2027-01-24" };
  const inIt = { place: "sprint:2027-01-11" };
  const tasks = [
    task("todo", { ...inIt, status: "To Do" }),
    task("doing", { ...inIt, status: "In Progress", deadline: "2027-02-20" }),
    task("due-inside", { ...inIt, status: "To Do", deadline: "2027-01-20" }),
    task("overdue", { ...inIt, status: "To Do", deadline: "2027-01-02" }),
    task("question", { place: "questions:2027-01-11", deadline: "2027-01-21" }),
    task("its-backlog", { place: "sprint-backlog:2027-01-11" }),
    task("next", { place: "sprint:2027-01-25", status: "To Do" }),
    task("by-status-alone", { status: "To Do" }),
    task("done", { ...inIt, status: "Done", completed: true, deadline: "2027-01-12" }),
  ];

  it("is the open tasks placed in the sprint itself, not its open questions or backlog (LIST.md)", () => {
    expect(inSprint(tasks, sprint).map((each) => each.id)).toEqual(["todo", "doing", "due-inside", "overdue"]);
  });

  it("lays them out overdue first, by day, then any day", () => {
    const plan = sprintPlan(inSprint(tasks, sprint), sprint, TaskDirectory.empty(), "2027-01-12");
    expect(plan.overdue.map((each) => each.id)).toEqual(["overdue"]);
    expect(plan.days).toHaveLength(14);
    expect(plan.days.find((day) => day.date === "2027-01-20")?.tasks.map((each) => each.id)).toEqual(["due-inside"]);
    expect(plan.anyDay.map((each) => each.id).sort()).toEqual(["doing", "todo"]);
  });

  it("offers each Lead once for the person filter", () => {
    const led = [task("a", { assignedToUserId: "sam" }), task("b", { assignedToUserId: "sam" }), task("c")];
    expect(sprintLeads(led, TaskDirectory.empty()).map((each) => each.userId)).toEqual(["sam"]);
  });
});

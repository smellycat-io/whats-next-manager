import { describe, expect, it } from "vitest";
import type { Task } from "life-dashboard-shared-types";
import { cardDrop, deadlineChangeText, deadlineOf, deadlineQuestion, moveChoices, moveOutcome, spotOf, stepTarget, teamMoveOf, withTeamSpots } from "./moves";
import type { PlaceDays } from "./places";
import { sprintLayout } from "./sprint-list";

// PMI's calendar: sprint 1 is December 28 to January 10, sprint 2 January 11 to 24.
const PMI = "2026-12-28";
const days = (more: Partial<PlaceDays> = {}): PlaceDays => ({ anchor: PMI, today: "2027-01-05", ...more });
const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, name: id, status: "Backlog", completed: false, createdAt: `2026-12-0${id.length}`, deadline: null, place: "backlog", projectId: "a", assignedToUserId: null, ...fields }) as Task;
const SPRINT_1 = { kind: "sprint", start: "2026-12-28" } as const;
const SPRINT_2 = { kind: "sprint", start: "2027-01-11" } as const;

describe("moveOutcome (LIST.md, Moving a task)", () => {
  it("puts a task where it was dropped, taking that spot", () => {
    expect(moveOutcome(task("t"), SPRINT_1, days(), "me")).toEqual({ place: "sprint:2026-12-28", status: null, leadUserId: null, takesSpot: true, broughtIn: false });
    expect(moveOutcome(task("t", { place: "sprint:2026-12-28", status: "To Do" }), { kind: "backlog", start: null }, days(), "me").place).toBe("backlog");
  });

  it("makes In Progress To Do in a later sprint, and keeps it in this one", () => {
    const working = task("t", { place: "sprint-backlog:2026-12-28", status: "In Progress" });
    expect(moveOutcome(working, SPRINT_2, days(), "me").status).toBe("To Do");
    expect(moveOutcome(working, SPRINT_1, days(), "me").status).toBeNull();
  });

  it("asks the team about someone else's task brought into a planned sprint, last in its open questions", () => {
    const planned = days({ plannedSprints: new Set(["2026-12-28"]) });
    const theirs = moveOutcome(task("t", { assignedToUserId: "sam" }), SPRINT_1, planned, "me");
    expect(theirs).toEqual({ place: "questions:2026-12-28", status: null, leadUserId: null, takesSpot: false, broughtIn: true });
  });

  it("brings the mover's own task, or one with no Lead, straight in, giving that one its Lead", () => {
    const planned = days({ plannedSprints: new Set(["2026-12-28"]) });
    expect(moveOutcome(task("t", { assignedToUserId: "me" }), SPRINT_1, planned, "me")).toMatchObject({ place: "sprint:2026-12-28", leadUserId: null, broughtIn: true });
    expect(moveOutcome(task("t"), SPRINT_1, planned, "me")).toMatchObject({ place: "sprint:2026-12-28", leadUserId: "me", broughtIn: true });
  });

  it("doesn't count a task already in the planned sprint as brought in", () => {
    const planned = days({ plannedSprints: new Set(["2026-12-28"]) });
    expect(moveOutcome(task("t", { place: "sprint:2026-12-28", status: "To Do", assignedToUserId: "sam" }), SPRINT_1, planned, "me")).toMatchObject({ place: "sprint:2026-12-28", broughtIn: false });
  });
});

describe("the deadline pop-up (LIST.md, Deadlines)", () => {
  it("asks when the sprint starts after the deadline, offering its last day", () => {
    expect(deadlineQuestion({ deadline: "2027-01-08" }, SPRINT_2, days())).toEqual({ deadline: "2027-01-08", sprintEnd: "2027-01-24" });
  });

  it("asks for a place with no sprint, offering to take it off", () => {
    expect(deadlineQuestion({ deadline: "2027-01-08" }, { kind: "backlog", start: null }, days())).toEqual({ deadline: "2027-01-08", sprintEnd: null });
  });

  it("never asks moving earlier, within the deadline's sprint, or with no deadline", () => {
    expect(deadlineQuestion({ deadline: "2027-01-20" }, SPRINT_1, days())).toBeNull();
    expect(deadlineQuestion({ deadline: "2027-01-20" }, { kind: "sprint-backlog", start: "2027-01-11" }, days())).toBeNull();
    expect(deadlineQuestion({ deadline: null }, { kind: "backlog", start: null }, days())).toBeNull();
  });

  it("saves the answer: a new date, none, or the one it has", () => {
    expect(deadlineOf({ deadline: "2027-01-24" })).toBe("2027-01-24");
    expect(deadlineOf("off")).toBeNull();
    expect(deadlineOf("keep")).toBeUndefined();
    expect(deadlineChangeText("2027-01-08", "2027-01-24")).toBe("Due Jan 24 (was Jan 8)");
    expect(deadlineChangeText("2027-01-08", null)).toBe("No deadline now (was Jan 8)");
  });
});

describe("Move", () => {
  it("offers every sprint and backlog the List shows", () => {
    const layout = sprintLayout([], days());
    expect(moveChoices(layout).map((choice) => choice.label)).toEqual(["This sprint", "This sprint: If we can get to it", "Next sprint", "Next sprint: If we can get to it", "Backlog"]);
  });

  it("steps up and down within a section, and knows where to put a task back", () => {
    expect(stepTarget(["a", "b", "c"], "b", "up")).toEqual({ before: "a" });
    expect(stepTarget(["a", "b", "c"], "b", "down")).toEqual({ after: "c" });
    expect(stepTarget(["a", "b", "c"], "a", "up")).toBeUndefined();
    expect(spotOf(["a", "b"], "b")).toEqual({ after: "a" });
    expect(spotOf(["a", "b"], "a")).toEqual({ before: "b" });
    expect(spotOf(["a"], "a")).toBeNull();
  });
});

describe("My tasks (LIST.md, My tasks)", () => {
  // A1 and A2 are Project A's, in this sprint; B2 is Project B's.
  const a1 = task("a1", { place: "sprint:2026-12-28" });
  const a2 = task("a2", { place: "sprint:2026-12-28" });
  const b2 = task("b2", { projectId: "b", place: "sprint:2026-12-28" });
  const teamOrder = (order: Record<string, string[]>) => (each: Task) => order[each.projectId as string];

  it("fills each Project and place's spots in the team's order", () => {
    const mine = [a2, b2, a1];
    expect(withTeamSpots(mine, teamOrder({ a: ["a1", "a2"] })).map((each) => each.id)).toEqual(["a1", "b2", "a2"]);
  });

  it("keeps a backlog task's spot apart from the sprint's", () => {
    const later = task("a3", { place: "backlog" });
    expect(withTeamSpots([later, a2, a1], teamOrder({ a: ["a1", "a2", "a3"] })).map((each) => each.id)).toEqual(["a3", "a1", "a2"]);
  });

  it("changes no Project's List moving A1 past B2", () => {
    expect(teamMoveOf([a1, b2, a2], "a1", { after: "b2" })).toBeNull();
  });

  it("moves A2 above A1 on Project A's List", () => {
    expect(teamMoveOf([a1, b2, a2], "a2", { before: "a1" })).toEqual({ place: "sprint:2026-12-28", target: { before: "a1" } });
    expect(teamMoveOf([a1, b2, a2], "a1", { after: "a2" })).toEqual({ place: "sprint:2026-12-28", target: { after: "a2" } });
  });
});

describe("a card dropped on a sprint Kanban column (LIST.md, Kanban)", () => {
  it("moves it into this sprint with its new status, from Unsorted or the sprint's backlog", () => {
    expect(cardDrop(task("t", { status: "Unsorted" }), "To Do", days())).toEqual({ place: "sprint:2026-12-28", status: "To Do" });
    expect(cardDrop(task("t", { place: "sprint-backlog:2026-12-28" }), "In Progress", days())).toEqual({ place: "sprint:2026-12-28", status: "In Progress" });
  });

  it("only marks it done on Done, with no order", () => {
    expect(cardDrop(task("t", { place: "sprint:2026-12-28", status: "To Do" }), "Done", days())).toBeNull();
  });

  it("keeps an Unsorted drop where it is, or in its sprint's backlog", () => {
    expect(cardDrop(task("t"), "Unsorted", days())).toEqual({ place: "backlog", status: "Unsorted" });
    expect(cardDrop(task("t", { place: "sprint:2026-12-28", status: "To Do" }), "Unsorted", days())).toEqual({ place: "sprint-backlog:2026-12-28", status: "Unsorted" });
  });
});

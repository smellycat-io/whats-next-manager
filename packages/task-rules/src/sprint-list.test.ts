import { afterEach, describe, expect, it } from "vitest";
import type { ProjectMember, Task } from "life-dashboard-shared-types";
import { NO_ONE_YET, answerQuestion, doneBetween, doneLately, ledByChoice, narrowLayout, openUnsorted, personChoices, questionReason, rolledOverLabel, sprintCounts, sprintLayout, withoutUnsorted } from "./sprint-list";

// PMI's calendar: sprint 1 is December 28 to January 10, sprint 2 January 11 to 24; Q1 2027 has no plan.
const PMI = "2026-12-28";
const days = (today: string, plannedQuarters: string[] = []) => ({ anchor: PMI, today, plannedQuarters: new Set(plannedQuarters) });
const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, name: id, status: "To Do", completed: false, completedAt: null, updatedAt: null, createdAt: `2026-12-0${id.length}`, deadline: null, place: "backlog", assignedToUserId: null, rolledOverFrom: null, ...fields }) as Task;
const ids = (tasks: Task[]) => tasks.map((each) => each.id);
const at = (day: number, month = 0, year = 2027) => new Date(year, month, day, 12).toISOString();

describe("sprintLayout, for a quarter with no plan (LIST.md, When the quarter has no plan)", () => {
  const tasks = [
    task("a", { place: "sprint:2026-12-28" }),
    task("bb", { place: "sprint:2026-12-28" }),
    task("q", { place: "questions:2026-12-28", status: "Backlog" }),
    task("sb", { place: "sprint-backlog:2026-12-28", status: "Backlog" }),
    task("next", { place: "sprint:2027-01-11" }),
    task("later", { place: "backlog", deadline: "2027-02-01", status: "Backlog" }),
    task("done", { completed: true, status: "Done", place: "sprint:2026-12-28", completedAt: at(4) }),
    task("old", { completed: true, status: "Done", completedAt: at(20, 11, 2026) }),
  ];
  const layout = sprintLayout(tasks, days("2027-01-05"), { "sprint:2026-12-28": ["bb", "a"] });

  it("shows this sprint with its open questions and backlog, in the team's order", () => {
    expect(layout.thisSprint.sprint.start).toBe("2026-12-28");
    expect(ids(layout.thisSprint.tasks)).toEqual(["bb", "a"]);
    expect(ids(layout.thisSprint.questions)).toEqual(["q"]);
    expect(ids(layout.thisSprint.backlog)).toEqual(["sb"]);
  });

  it("shows the next sprint alone, with no quarter, then the Backlog with a later deadline in it", () => {
    expect(layout.quarter).toBeNull();
    expect(layout.coming.map((section) => section.sprint.start)).toEqual(["2027-01-11"]);
    expect(ids(layout.coming[0].tasks)).toEqual(["next"]);
    expect(layout.quarterBacklog).toBeNull();
    expect(ids(layout.backlog)).toEqual(["later"]);
  });

  it("ends with what was done this sprint only", () => {
    expect(ids(layout.done)).toEqual(["done"]);
  });

  it("narrows to one person's tasks, keeping the team's order and every sprint", () => {
    const narrowed = narrowLayout(layout, (each) => each.id !== "bb" && each.id !== "next");
    expect(ids(narrowed.thisSprint.tasks)).toEqual(["a"]);
    expect(narrowed.coming.map((section) => section.tasks.length)).toEqual([0]);
    expect(ids(narrowed.done)).toEqual(["done"]);
  });

  it("shows the planned quarter's other sprints, its planning week and its backlog", () => {
    const planned = sprintLayout([task("qb", { place: "quarter:2026-12-28" })], days("2027-01-05", ["2026-12-28"]));
    expect(planned.quarter?.label).toBe("Q1 2027");
    expect(planned.coming.map((section) => section.sprint.start)).toEqual(["2027-01-11", "2027-01-25", "2027-02-08", "2027-02-22", "2027-03-08"]);
    expect(planned.planning?.start).toBe("2027-03-22");
    expect(ids(planned.quarterBacklog ?? [])).toEqual(["qb"]);
  });
});

afterEach(() => {
  delete process.env.TZ;
});

describe("Kanban's Unsorted column (LIST.md, Kanban)", () => {
  const tasks = [
    task("a", { place: "sprint:2026-12-28" }),
    task("u1", { place: "backlog", status: "Unsorted" }),
    task("u2", { place: "sprint-backlog:2026-12-28", status: "Unsorted" }),
    task("u3", { place: "sprint:2027-01-11", status: "Unsorted" }),
    task("sb", { place: "sprint-backlog:2026-12-28", status: "Backlog" }),
    task("gone", { place: "backlog", status: "Unsorted", completed: true, completedAt: at(4) }),
  ];
  const layout = sprintLayout(tasks, days("2027-01-05"), { backlog: ["u1"] });

  it("shows every open Unsorted task, wherever it is, and no done one", () => {
    expect(ids(openUnsorted(layout)).sort()).toEqual(["u1", "u2", "u3"]);
  });

  it("isn't repeated in the sprint's backlog below", () => {
    expect(ids(withoutUnsorted(layout.thisSprint).backlog)).toEqual(["sb"]);
    expect(ids(withoutUnsorted(layout.thisSprint).tasks)).toEqual(["a"]);
  });

  it("follows the people switch and the search", () => {
    expect(ids(openUnsorted(narrowLayout(layout, (each) => each.id === "u2")))).toEqual(["u2"]);
  });
});

describe("done sections", () => {
  it("go by the finishing day on this device, newest first", () => {
    process.env.TZ = "America/Denver";
    // 6 pm in Salt Lake City on January 10 is already January 11 in UTC.
    const lateOnLastDay = task("late", { completed: true, completedAt: new Date(Date.UTC(2027, 0, 11, 1)).toISOString() });
    const early = task("early", { completed: true, completedAt: at(2) });
    expect(ids(doneBetween([early, lateOnLastDay], "2026-12-28", "2027-01-10"))).toEqual(["late", "early"]);
  });

  it("show the last 14 days where there's no fixed sprint", () => {
    const tasks = [task("in", { completed: true, completedAt: at(1) }), task("out", { completed: true, completedAt: at(20, 11, 2026) }), task("open")];
    expect(ids(doneLately(tasks, "2027-01-05"))).toEqual(["in"]);
  });
});

describe("rows and headings", () => {
  it("count what's open and done", () => {
    expect(sprintCounts(3, 2)).toBe("3 open · 2 done");
  });

  it("say where a task rolled over from, and why it's an open question", () => {
    expect(rolledOverLabel({ rolledOverFrom: "2026-12-28" })).toBe("Rolled over from Dec 28 to Jan 10");
    expect(rolledOverLabel({ rolledOverFrom: null })).toBeNull();
    expect(questionReason({ deadline: "2027-01-20", rolledOverFrom: "2026-12-28" })).toBe("Rolled over from Dec 28 to Jan 10. Due Jan 20.");
    expect(questionReason({ deadline: "2027-01-08", rolledOverFrom: null })).toBe("Due Jan 8. The deadline came after planning.");
  });

  it("answer an open question into its own sprint or backlog", () => {
    expect(answerQuestion({ place: "questions:2027-01-11" }, "sprint")).toEqual({ place: "sprint:2027-01-11" });
    expect(answerQuestion({ place: "questions:2027-01-11" }, "sprint-backlog")).toEqual({ place: "sprint-backlog:2027-01-11" });
    expect(answerQuestion({ place: "sprint:2027-01-11" }, "sprint")).toBeNull();
  });
});

describe("the people switch (LIST.md, People switch)", () => {
  const people = [{ userId: "sam", displayName: "Sam", role: "editor" }, { userId: "ana", displayName: "Ana", role: "owner" }, { userId: "lee", displayName: "Lee", role: "none" }] as ProjectMember[];

  it("offers Everyone, each person on the Project by name, then No one yet", () => {
    expect(personChoices(people).map((choice) => choice.label)).toEqual(["Everyone", "Ana", "Sam", "No one yet"]);
  });

  it("goes by the Lead", () => {
    expect(ledByChoice({ assignedToUserId: "sam" }, "")).toBe(true);
    expect(ledByChoice({ assignedToUserId: "sam" }, "sam")).toBe(true);
    expect(ledByChoice({ assignedToUserId: "sam" }, "ana")).toBe(false);
    expect(ledByChoice({ assignedToUserId: null }, NO_ONE_YET)).toBe(true);
    expect(ledByChoice({ assignedToUserId: "sam" }, NO_ONE_YET)).toBe(false);
  });
});

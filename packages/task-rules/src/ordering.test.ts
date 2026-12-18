import { describe, expect, it } from "vitest";
import type { Subtask, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { groupByProject, groupByStatus, hasActiveAgent, NO_PROJECT, sortForList, sortSubtasks, sprintWindowEnd, statusChange } from "./ordering";
import { timeAgo } from "./time";

const directory = new TaskDirectory({
  areas: [
    { id: "pin", name: "PIN", kind: "work", defaultPriorityLevelId: "safety", sharedWorkspaceId: null },
    { id: "personal", name: "Personal", kind: "life", defaultPriorityLevelId: "love", sharedWorkspaceId: null },
  ],
  projects: [{ id: "maf", name: "MAF engagement", areaIds: ["pin"], isWorkRole: true, marketRateMin: null, marketRateMax: null, shared: false, role: null, settings: null, workspaceId: null, priorityLevelId: null }],
  levels: [
    { id: "safety", name: "Safety", order: 1 },
    { id: "physio", name: "Physiological", order: 0 },
    { id: "love", name: "Love/Belonging", order: 2 },
  ],
});

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    projectId: null,
    name: id,
    description: null,
    deadline: null,
    startDate: null,
    blockedByTaskIds: [],
    priorityLevelId: null,
    importance: null,
    areaIds: [],
    status: "To Do",
    completed: false,
    subtasks: [],
    linkedCalendarEventId: null,
    assignedToUserId: null,
    source: "web",
    createdAt: null,
    updatedAt: null,
    createdBy: null,
    agentState: null,
    agentClaimedBy: null,
    agentClaimedAt: null,
    agentHeartbeatAt: null,
    filingReason: null,
    estimatedCost: null,
    actualCost: null,
    costUnknown: false,
    programId: null,
    ...fields,
  };
}

describe("sortForList", () => {
  it("orders by ladder position, then deadline, with unknown levels and no deadline last", () => {
    const tasks = [
      task("no-level"),
      task("love", { priorityLevelId: "love" }),
      task("safety-later", { priorityLevelId: "safety", deadline: "2026-12-10" }),
      task("safety-undated", { priorityLevelId: "safety" }),
      task("safety-sooner", { priorityLevelId: "safety", deadline: "2026-12-01" }),
      task("physio", { priorityLevelId: "physio" }),
    ];
    expect(sortForList(tasks, directory, "2026-11-01").map((t) => t.id)).toEqual([
      "physio",
      "safety-sooner",
      "safety-later",
      "safety-undated",
      "love",
      "no-level",
    ]);
  });

  it("orders by importance within a ladder level, 1 first, but never past a higher level", () => {
    const tasks = [
      task("safety-8", { priorityLevelId: "safety", importance: 8 }),
      task("love-1", { priorityLevelId: "love", importance: 1 }),
      task("safety-none", { priorityLevelId: "safety", deadline: "2026-12-01" }),
      task("safety-2", { priorityLevelId: "safety", importance: 2, deadline: "2026-12-20" }),
    ];
    expect(sortForList(tasks, directory, "2026-11-01").map((t) => t.id)).toEqual(["safety-2", "safety-8", "safety-none", "love-1"]);
  });

  it("puts tasks due within 14 days, overdue included, ahead of importance, nearest deadline first", () => {
    const tasks = [
      task("p1-later", { priorityLevelId: "safety", importance: 1, deadline: "2026-12-22" }),
      task("p9-day-14", { priorityLevelId: "safety", importance: 9, deadline: "2026-12-21" }),
      task("p5-overdue", { priorityLevelId: "safety", importance: 5, deadline: "2026-12-01" }),
      task("p2-undated", { priorityLevelId: "safety", importance: 2 }),
      task("p8-tomorrow", { priorityLevelId: "safety", importance: 8, deadline: "2026-12-08" }),
    ];
    expect(sortForList(tasks, directory, "2026-12-07").map((t) => t.id)).toEqual([
      "p5-overdue",
      "p8-tomorrow",
      "p9-day-14",
      "p1-later",
      "p2-undated",
    ]);
  });

  it("never lifts a task due soon past a higher ladder level", () => {
    const tasks = [
      task("love-due-today", { priorityLevelId: "love", deadline: "2026-12-07" }),
      task("safety-p10", { priorityLevelId: "safety", importance: 10 }),
    ];
    expect(sortForList(tasks, directory, "2026-12-07").map((t) => t.id)).toEqual(["safety-p10", "love-due-today"]);
  });
});

describe("sprintWindowEnd", () => {
  it("is 14 days after today, across a month and year end", () => {
    expect(sprintWindowEnd("2026-12-07")).toBe("2026-12-21");
    expect(sprintWindowEnd("2026-12-25")).toBe("2027-01-08");
  });
});

describe("sortSubtasks", () => {
  const subtask = (id: string, fields: Partial<Subtask> = {}): Subtask => ({
    id,
    name: id,
    status: "To Do",
    completed: false,
    importance: null,
    deadline: null,
    ...fields,
  });

  it("orders by importance, then deadline, keeping the added order otherwise", () => {
    const subtasks = [
      subtask("first-added"),
      subtask("dated", { deadline: "2026-12-05" }),
      subtask("p7", { importance: 7 }),
      subtask("second-added"),
      subtask("p1", { importance: 1 }),
    ];
    expect(sortSubtasks(subtasks).map((s) => s.id)).toEqual(["p1", "p7", "dated", "first-added", "second-added"]);
  });
});

describe("groupByProject", () => {
  it("puts standalone tasks under No project, after the named projects", () => {
    const groups = groupByProject([task("loose"), task("report", { projectId: "maf" })], directory);
    expect(groups.map((group) => [group.name, group.tasks.map((t) => t.id)])).toEqual([
      ["MAF engagement", ["report"]],
      [NO_PROJECT, ["loose"]],
    ]);
  });
});

describe("groupByStatus", () => {
  it("has every column, empty ones included", () => {
    const columns = groupByStatus([task("new", { status: "Unsorted" })], directory);
    expect(Object.keys(columns)).toEqual(["Unsorted", "Backlog", "To Do", "In Progress", "Done"]);
    expect(columns.Unsorted.map((t) => t.id)).toEqual(["new"]);
    expect(columns.Done).toEqual([]);
  });
});

describe("statusChange", () => {
  it("completes a task moved to Done and reopens one moved out", () => {
    expect(statusChange("Done")).toEqual({ status: "Done", completed: true });
    expect(statusChange("To Do")).toEqual({ status: "To Do", completed: false });
  });
});

describe("hasActiveAgent", () => {
  it("is true only while an agent is waiting on or working on the task", () => {
    expect(["queued", "claimed", "running"].map((state) => hasActiveAgent(task("t", { agentState: state as Task["agentState"] })))).toEqual([
      true,
      true,
      true,
    ]);
    expect(hasActiveAgent(task("t", { agentState: "needs_review" }))).toBe(false);
    expect(hasActiveAgent(task("t"))).toBe(false);
  });
});

describe("TaskDirectory", () => {
  it("uses the task's own Areas, falling back to its project's", () => {
    expect(directory.areaNames(task("t", { areaIds: ["personal"], projectId: "maf" }))).toEqual(["Personal"]);
    expect(directory.areaNames(task("t", { projectId: "maf" }))).toEqual(["PIN"]);
    expect(directory.areaNames(task("t", { areaIds: ["deleted-area"] }))).toEqual([]);
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  it("rounds to the largest whole unit", () => {
    expect(timeAgo("2026-11-30T11:59:30Z", now)).toBe("just now");
    expect(timeAgo("2026-11-30T11:55:00Z", now)).toBe("5 minutes ago");
    expect(timeAgo("2026-11-30T09:00:00Z", now)).toBe("3 hours ago");
    expect(timeAgo("2026-11-29T12:00:00Z", now)).toBe("yesterday");
    expect(timeAgo("2026-11-27T12:00:00Z", now)).toBe("3 days ago");
  });

  it("says one of a unit in the singular", () => {
    expect(timeAgo("2026-11-30T11:00:00Z", now)).toBe("1 hour ago");
    expect(timeAgo("2026-11-30T11:59:00Z", now)).toBe("1 minute ago");
  });

  it("words times still ahead as future", () => {
    expect(timeAgo("2026-12-01T12:00:00Z", now)).toBe("tomorrow");
    expect(timeAgo("2026-11-30T14:00:00Z", now)).toBe("in 2 hours");
  });
});

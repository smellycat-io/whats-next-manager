import { describe, expect, it } from "vitest";
import type { Project, Task } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import { dayLabel, ladderGroups, nextTask, progressOf, rangeLabel, spaceItems, spacesByMostUsed, sprintDays, sprintLists, sprintTasks, sprintWeeks, taskQuestions } from "./dashboard";

const TODAY = "2026-12-17";
const ME = "me";

const project = (id: string, fields: Partial<Project> = {}): Project => ({
  id,
  name: id,
  areaIds: [],
  isWorkRole: false,
  marketRateMin: null,
  marketRateMax: null,
  shared: false,
  role: null,
  settings: null,
  workspaceId: null,
  priorityLevelId: null,
  ...fields,
});

/** Household (an Area), Studio (a Workspace) with Harbor in it, and Portfolio with no level. */
const directory = new TaskDirectory({
  areas: [
    { id: "household", name: "Household", kind: "life", defaultPriorityLevelId: "physio", sharedWorkspaceId: null },
    { id: "painting", name: "Painting", kind: "life", defaultPriorityLevelId: "self", sharedWorkspaceId: null },
  ],
  workspaces: [{ id: "studio", name: "Studio", role: "owner", priorityLevelId: "safety" }],
  projects: [
    project("harbor", { name: "Harbor Studio site", shared: true, role: "owner", workspaceId: "studio", priorityLevelId: "safety" }),
    project("canvas", { name: "Canvas", areaIds: ["painting"] }),
    project("portfolio", { name: "Portfolio" }),
  ],
  levels: [
    { id: "safety", name: "Safety", order: 1 },
    { id: "physio", name: "Physiological", order: 0 },
    { id: "self", name: "Self-actualization", order: 4 },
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

describe("the two-week sprint", () => {
  const tasks = [
    task("dogs", { areaIds: ["household"], priorityLevelId: "physio", deadline: TODAY }),
    task("late", { areaIds: ["household"], priorityLevelId: "physio", deadline: "2026-12-10" }),
    task("homepage", { projectId: "harbor", deadline: "2026-12-18", assignedToUserId: ME, programId: "design" }),
    task("gallery", { projectId: "harbor", deadline: "2026-12-23", assignedToUserId: "sam", programId: "design" }),
    task("launch-email", { projectId: "harbor", deadline: "2026-12-30", programId: "launch" }),
    task("too-far", { areaIds: ["household"], deadline: "2026-12-31" }),
    task("done", { areaIds: ["household"], deadline: TODAY, completed: true }),
    task("undated", { areaIds: ["household"] }),
  ];

  it("is the 14 days from today, plus anything overdue, open tasks only", () => {
    expect(sprintDays(TODAY)).toHaveLength(14);
    expect(sprintDays(TODAY).at(-1)).toBe("2026-12-30");
    expect(sprintTasks(tasks, directory, TODAY).map((one) => one.id).sort()).toEqual(["dogs", "gallery", "homepage", "late", "launch-email"]);
  });

  it("splits into this week, overdue included, and next", () => {
    const [thisWeek, nextWeek] = sprintWeeks(sprintTasks(tasks, directory, TODAY), TODAY);
    expect(thisWeek.label).toBe("Dec 17 to 23");
    expect(thisWeek.tasks.map((one) => one.id).sort()).toEqual(["dogs", "gallery", "homepage", "late"]);
    expect(nextWeek).toEqual({ label: "Dec 24 to 30", tasks: [expect.objectContaining({ id: "launch-email" })] });
    expect(rangeLabel("2026-12-28", "2027-01-03")).toBe("Dec 28 to Jan 3");
  });

  it("lists Your tasks, All tasks, then each context with something due", () => {
    const sprint = sprintTasks(tasks, directory, TODAY);
    const lists = (scope: Parameters<typeof sprintLists>[1]) => sprintLists(sprint, scope, directory, ME).map((list) => `${list.label} ${list.tasks.length}`);
    // Personal tasks and ones assigned to me are mine; Painting has nothing due.
    expect(lists({ kind: "home" })).toEqual(["Your tasks 3", "All tasks 5", "Studio 3", "Household 2"]);
    expect(lists({ kind: "workspace", id: "studio" })).toEqual(["Your tasks 3", "All tasks 5", "Harbor Studio site 3"]);
    expect(
      lists({
        kind: "project",
        id: "harbor",
        programs: [
          { id: "design", name: "Design" },
          { id: "build", name: "Build" },
          { id: "launch", name: "Launch" },
        ],
      }),
    ).toEqual(["Your tasks 3", "All tasks 5", "Design 2", "Launch 1"]);
  });

  it("labels days the way the cards show them", () => {
    expect([dayLabel("2026-12-10", TODAY), dayLabel(TODAY, TODAY), dayLabel("2026-12-18", TODAY), dayLabel("2026-12-28", TODAY)]).toEqual(["Overdue · Dec 10", "Today", "Tomorrow", "Mon, Dec 28"]);
  });

  it("puts the first task due today on the Next card", () => {
    expect(nextTask(sprintTasks(tasks, directory, TODAY), TODAY)?.id).toBe("dogs");
    expect(nextTask([task("tomorrow", { deadline: "2026-12-18" })], TODAY)).toBeUndefined();
  });
});

describe("areas, workspaces and projects", () => {
  const tasks = [task("a", { areaIds: ["household"] }), task("b", { areaIds: ["household"] }), task("c", { projectId: "harbor" }), task("d", { areaIds: ["household"], completed: true })];

  it("groups every space under its level in ladder order, with No level last", () => {
    const groups = ladderGroups(spaceItems(tasks, directory), directory);
    expect(groups.map((group) => `${group.position ?? "-"} ${group.name}: ${group.items.map((item) => `${item.name} (${item.detail}, ${item.openCount})`).join(", ")}`)).toEqual([
      "1 Physiological: Household (Area, 2)",
      "2 Safety: Studio (Workspace, 1), Harbor Studio site (Project in Studio, 1)",
      // Canvas has no level of its own, so it takes its first Area's.
      "3 Self-actualization: Painting (Area, 0), Canvas (Project, 0)",
      "- No level: Portfolio (Project, 0)",
    ]);
  });

  it("leaves out No level when everything has one", () => {
    const placed = spaceItems(tasks, directory).filter((item) => item.id !== "portfolio");
    expect(ladderGroups(placed, directory).map((group) => group.name)).toEqual(["Physiological", "Safety", "Self-actualization"]);
  });

  it("lists them by most visited, the rest keeping their order", () => {
    const visits = { "project/harbor": 5, "area/painting": 2 };
    expect(spacesByMostUsed(spaceItems(tasks, directory), visits).map((item) => item.name)).toEqual(["Harbor Studio site", "Painting", "Household", "Studio", "Canvas", "Portfolio"]);
  });
});

describe("open questions and progress", () => {
  it("asks about filing guesses, unfiled tasks, unknown costs, overdue tasks and stale ones, each task once", () => {
    const questions = taskQuestions(
      [
        task("guess", { filingReason: "Sounds like Studio", deadline: "2026-12-01", areaIds: ["household"] }),
        task("lenses"),
        task("late", { deadline: "2026-12-16", areaIds: ["household"] }),
        task("insurance", { costUnknown: true, deadline: "2026-12-10", areaIds: ["household"] }),
        task("gate", { updatedAt: "2026-11-20T10:00:00Z", areaIds: ["household"] }),
        task("fresh", { updatedAt: "2026-12-01T10:00:00Z", areaIds: ["household"] }),
        task("done-late", { deadline: "2026-12-01", completed: true }),
      ],
      TODAY,
    );
    expect(questions.map((question) => `${question.kind} ${question.task.id}`)).toEqual(["filing guess", "unfiled lenses", "cost insurance", "overdue late", "stale gate"]);
  });

  it("counts done, overdue and the next deadline", () => {
    expect(progressOf([task("a", { completed: true }), task("b", { deadline: "2026-12-10" }), task("c", { deadline: "2026-12-20" }), task("d", { deadline: "2026-12-18" })], TODAY)).toEqual({
      done: 1,
      total: 4,
      overdue: 1,
      nextDue: "2026-12-18",
    });
  });
});

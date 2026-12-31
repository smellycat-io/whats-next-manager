import { describe, expect, it } from "vitest";
import type { PlacedBudgetLine, Project, Task, TrackerRow } from "life-dashboard-shared-types";
import { TaskDirectory } from "./directory";
import {
  budgetScopes,
  contextOf,
  type DashboardTracker,
  dayLabel,
  ladderGroups,
  ladderLayout,
  mostOver,
  nextTask,
  programsOf,
  progressOf,
  projectCards,
  questionGroups,
  rangeLabel,
  spaceItems,
  spacesByMostUsed,
  sprintDays,
  sprintLists,
  sprintTasks,
  sprintEndLine,
  PRIORITY_FILL,
  sprintWeeks,
  taskQuestions,
  trackerSpaces,
  whenDue,
  withAnswer,
} from "./dashboard";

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
  workspaces: [{ id: "studio", name: "Studio", role: "owner", priorityLevelId: "safety", areaIds: [], sprintAnchor: null }],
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
    involvedUserIds: [],
    source: "web",
    createdAt: null,
    updatedAt: null,
    completedAt: null,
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
    deskId: null,
    epicId: null,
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

  it("ends with what else is due through the sprint's last day", () => {
    const yours = { key: "yours", label: "Your tasks", tasks: [] };
    expect(sprintEndLine(yours, true, TODAY)).toBe("Nothing else due through Dec 30.");
    expect(sprintEndLine(yours, false, TODAY)).toBe("Nothing due for you through Dec 30.");
    expect(sprintEndLine({ ...yours, key: "all" }, false, TODAY)).toBe("Nothing due through Dec 30.");
  });

  it("lists Your tasks, All tasks, then each context with something due", () => {
    const lists = (scope: Parameters<typeof sprintLists>[1]) => sprintLists(tasks, scope, directory, ME, TODAY).map((list) => `${list.label} ${list.tasks.length}`);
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

  it("shows the top open tasks by priority when nothing's due", () => {
    const undatedOnly = [
      task("later", { areaIds: ["household"], deadline: "2027-02-01" }),
      task("urgent", { areaIds: ["household"], priorityLevelId: "physio" }),
      task("someday", { areaIds: ["household"] }),
      task("finished", { areaIds: ["household"], priorityLevelId: "physio", completed: true }),
      ...["a", "b", "c", "d"].map((id) => task(`more-${id}`, { areaIds: ["household"] })),
    ];
    const [yours, all] = sprintLists(undatedOnly, { kind: "home" }, directory, ME, TODAY);
    expect(yours.byPriority).toBe(true);
    expect(yours.tasks).toHaveLength(PRIORITY_FILL);
    expect(yours.tasks[0].id).toBe("urgent");
    expect(yours.tasks.map((one) => one.id)).not.toContain("finished");
    expect(all.byPriority).toBe(true);
    expect(sprintEndLine(yours, true, TODAY)).toBe("Nothing due through Dec 30, so these are the top priorities.");

    // Something due wins, and nothing open at all stays empty.
    expect(sprintLists(tasks, { kind: "home" }, directory, ME, TODAY)[0].byPriority).toBeUndefined();
    const [empty] = sprintLists([], { kind: "home" }, directory, ME, TODAY);
    expect([empty.tasks, empty.byPriority]).toEqual([[], undefined]);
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

  it("lays out ladder order with spaces on no level first, empty levels in one line", () => {
    const layout = ladderLayout(spaceItems(tasks, directory), directory);
    expect(layout.unplaced.map((item) => item.name)).toEqual(["Portfolio"]);
    expect(layout.levels.map((group) => group.name)).toEqual(["Physiological", "Safety", "Self-actualization"]);
    expect(layout.emptyLine).toBeNull();
    const fewer = ladderLayout(spaceItems(tasks, directory).filter((item) => item.levelId !== "safety" && item.kind !== "area"), directory);
    expect(fewer.emptyLine).toBe("Nothing on Physiological or Safety yet.");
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

  it("asks no cost questions while budgets are in preview, so an unknown cost is asked about otherwise", () => {
    const insurance = task("insurance", { costUnknown: true, deadline: "2026-12-10", areaIds: ["household"] });
    expect(taskQuestions([insurance], TODAY, { costs: false }).map(({ kind }) => kind)).toEqual(["overdue"]);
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

const row = (id: string, tab: TrackerRow["tab"], cells: Record<string, string>, clientAnswer: string | null = null): TrackerRow => ({
  id,
  tab,
  ledBy: null,
  position: 0,
  cells,
  clientAnswer,
  taskId: null,
  updatedAt: "2026-12-01T00:00:00Z",
  updatedBy: ME,
});

describe("project cards and the open question groups", () => {
  const harbor: DashboardTracker = {
    space: { kind: "project", id: "harbor" },
    name: "Harbor Studio site",
    rows: [row("design", "programs", { name: "Design", questions: "Which fonts?" }), row("build", "programs", { name: "Build" })],
  };
  const tasks = [
    task("homepage", { projectId: "harbor", programId: "design", deadline: "2026-12-18" }),
    task("gallery", { projectId: "harbor", programId: "design", completed: true, status: "Done" }),
    task("hosting", { projectId: "harbor", programId: "build", deadline: "2026-12-16" }),
    task("frame", { projectId: "canvas", completed: true, status: "Done" }),
  ];

  it("reads a Project's programs from its tracker", () => {
    expect(programsOf(harbor)).toEqual([
      { id: "design", name: "Design" },
      { id: "build", name: "Build" },
    ]);
  });

  it("shows Home only the projects with open tasks, and a Workspace all of its Projects", () => {
    expect(projectCards({ kind: "home" }, tasks, [harbor], directory, TODAY).map(({ name, detail, openQuestions }) => [name, detail, openQuestions])).toEqual([["Harbor Studio site", "Studio", 1]]);
    expect(projectCards({ kind: "workspace", id: "studio" }, tasks, [harbor], directory, TODAY).map(({ name, progress }) => [name, progress.done, progress.total, progress.overdue])).toEqual([["Harbor Studio site", 1, 3, 1]]);
  });

  it("shows a Project its programs, each opening the Project", () => {
    const cards = projectCards({ kind: "project", id: "harbor", programs: programsOf(harbor) }, tasks, [harbor], directory, TODAY);
    expect(cards.map(({ name, progress, openQuestions, opens }) => [name, progress.done, progress.total, progress.nextDue, openQuestions, opens.id])).toEqual([
      ["Design", 1, 2, "2026-12-18", 1, "harbor"],
      ["Build", 0, 1, null, 0, "harbor"],
    ]);
  });

  it("puts the programs with the most open questions first", () => {
    const asked = { ...harbor, rows: [row("design", "programs", { name: "Design" }), row("build", "programs", { name: "Build", questions: "Who hosts?" })] };
    const cards = projectCards({ kind: "project", id: "harbor", programs: programsOf(asked) }, tasks, [asked], directory, TODAY);
    expect(cards.map(({ name, openQuestions }) => [name, openQuestions])).toEqual([
      ["Build", 1],
      ["Design", 0],
    ]);
  });

  it("puts What's Next's questions first, then each tracker's, leaving out empty groups", () => {
    const groups = questionGroups({ kind: "home" }, tasks, [harbor, { space: { kind: "project", id: "quiet" }, name: "Quiet", rows: [] }], TODAY);
    expect(groups.map(({ label, questions }) => [label, questions.length])).toEqual([
      ["From What\u2019s Next", 1],
      ["Harbor Studio site", 1],
    ]);
    expect(questionGroups({ kind: "project", id: "harbor", programs: [] }, [], [harbor], TODAY).map(({ label }) => label)).toEqual(["From the project"]);
  });

  it("adds a typed answer to the row's client answer", () => {
    const [question] = questionGroups({ kind: "home" }, [], [harbor], TODAY)[0].questions;
    if (question.kind !== "tracker") throw new Error("expected a tracker question");
    expect(withAnswer(harbor.rows[0], question.question, "Schibsted")).toBe(`${question.question.column}: Schibsted`);
    expect(withAnswer(row("design", "programs", {}, "Earlier"), question.question, "Schibsted")).toBe(`Earlier\n${question.question.column}: Schibsted`);
  });

  it("says when a card is next due", () => {
    expect([whenDue(TODAY, TODAY), whenDue("2026-12-18", TODAY), whenDue("2026-12-22", TODAY)]).toEqual(["today", "tomorrow", "Dec 22"]);
  });
});

describe("the budget preview", () => {
  const line = (category: string, kind: PlacedBudgetLine["kind"], budgeted: number, actual: number): PlacedBudgetLine => ({
    kind,
    category,
    budgeted,
    actual,
    where: { kind: "area", id: "household", name: "Household" },
  });

  it("names the expense most over its budget", () => {
    expect(mostOver([line("Dogs", "expense", 160, 188), line("Software", "expense", 150, 142), line("Vet", "expense", 50, 60), line("Paycheck", "income", 1900, 2500)])?.category).toBe("Dogs");
    expect(mostOver([line("Rent", "expense", 1250, 1250)])).toBeUndefined();
  });
});

describe("what each dashboard reads", () => {
  it("reads every shared Project's tracker on Home, and a Workspace's own first", () => {
    expect(trackerSpaces({ kind: "home" }, directory).map(({ space }) => `${space.kind}/${space.id}`)).toEqual(["project/harbor"]);
    expect(trackerSpaces({ kind: "workspace", id: "studio" }, directory).map(({ space }) => `${space.kind}/${space.id}`)).toEqual(["workspace/studio", "project/harbor"]);
    expect(trackerSpaces({ kind: "project", id: "portfolio" }, directory)).toEqual([]);
  });

  it("says where a sprint row sits: its program on a Project, its project or Areas elsewhere", () => {
    const homepage = task("homepage", { projectId: "harbor", programId: "design" });
    const dogs = task("dogs", { areaIds: ["household"] });
    expect(contextOf(homepage, { kind: "project", id: "harbor", programs: [{ id: "design", name: "Design" }] }, directory)).toBe("Design");
    expect(contextOf(homepage, { kind: "home" }, directory)).toBe("Harbor Studio site");
    expect(contextOf(dogs, { kind: "home" }, directory)).toBe("Household");
    expect(contextOf(task("loose"), { kind: "home" }, directory)).toBe("Not filed");
  });

  it("offers the Budget page each Workspace with its Projects, then other projects, then Areas", () => {
    expect(budgetScopes(directory).map(({ name, canEdit }) => [name, canEdit])).toEqual([
      ["Studio", true],
      ["Harbor Studio site", true],
      ["Canvas", true],
      ["Portfolio", true],
      ["Household", true],
      ["Painting", true],
    ]);
  });
});

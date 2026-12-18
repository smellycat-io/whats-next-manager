import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Budgets on dashboards, and how they add up (BUDGETS.md). */
const app = createApp();
const ME = TEST_USER_ID;
const asReader = { [TEST_USER_HEADER]: "reader" };
const asFinance = { [TEST_USER_HEADER]: "counter" };
const asStaff = { [TEST_USER_HEADER]: "sam" };
const money = (incomeBudgeted: number, incomeActual: number, expenseBudgeted: number, expenseActual: number) => ({
  income: { budgeted: incomeBudgeted, actual: incomeActual },
  expense: { budgeted: expenseBudgeted, actual: expenseActual },
});

/**
 * PMI: a Workspace with MAF, a Project with the Peter and the Wolf
 * program. Work: my Area, with a personal project filed under it.
 */
beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#counter", type: "MEMBER", role: "finance" },
    // Staff as stored before PERMISSIONS.md.
    { pk: "WORKSPACE#pmi", sk: "MEMBER#sam", type: "MEMBER", role: "member" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pmi" },
    { pk: "PROJECT#maf", sk: "TRACKER_ROW#wolf", type: "TRACKER_ROW", tab: "programs", cells: { name: "Peter and the Wolf" }, position: 1 },
    { pk: "PROJECT#maf", sk: "TRACKER_ROW#trust", type: "TRACKER_ROW", tab: "operations", cells: { name: "Trust" }, position: 1 },
    { pk: "PROJECT#maf", sk: "TASK#hall", type: "TASK", name: "Book the hall", projectId: "maf", programId: "wolf", estimatedCost: 4000, actualCost: 3500 },
    { pk: "PROJECT#maf", sk: "TASK#site", type: "TASK", name: "Website", projectId: "maf", estimatedCost: 1200 },
    { pk: "PROJECT#maf", sk: "TASK#call", type: "TASK", name: "Call Brian", projectId: "maf" },
    { pk: `USER#${ME}`, sk: "AREA#work", type: "AREA", name: "Work" },
    { pk: `USER#${ME}`, sk: "PROJECT#side", type: "PROJECT", name: "Side gig", areaIds: ["work"] },
    { pk: `USER#${ME}`, sk: "TASK#gear", type: "TASK", name: "Gear", projectId: "side", areaIds: ["work"], estimatedCost: 300 },
    { pk: `USER#${ME}`, sk: "TASK#course", type: "TASK", name: "Course", areaIds: ["work"], actualCost: 50 },
  ]),
);

describe("budgets", () => {
  it("add up a program's lines and tasks into its Project, and Projects into their Workspace", async () => {
    await request(app).post("/projects/maf/budget/lines").send({ kind: "income", category: "Grant", budgeted: 10000, actual: 5000, programId: "wolf" });
    await request(app).post("/projects/maf/budget/lines").send({ kind: "expense", category: "Admin", budgeted: 800 });
    await request(app).post("/workspaces/pmi/budget/lines").send({ kind: "expense", category: "PMI overhead", budgeted: 100, actual: 100 });

    const program = await request(app).get("/projects/maf/budget").query({ program: "wolf" }).set(asFinance);
    expect(program.body.lines.map((line: { category: string }) => line.category)).toEqual(["Grant"]);
    expect(program.body.parts).toEqual([{ kind: "task", id: "hall", name: "Book the hall", totals: money(0, 0, 4000, 3500) }]);
    expect(program.body.total).toEqual(money(10000, 5000, 4000, 3500));

    const project = await request(app).get("/projects/maf/budget").set(asFinance);
    expect(project.body.lines.map((line: { category: string }) => line.category)).toEqual(["Admin"]);
    expect(project.body.parts.map((part: { kind: string; name: string }) => `${part.kind} ${part.name}`)).toEqual(["program Peter and the Wolf", "task Website"]);
    expect(project.body.total).toEqual(money(10000, 5000, 6000, 3500));

    const workspace = await request(app).get("/workspaces/pmi/budget").set(asFinance);
    expect(workspace.body.parts).toEqual([{ kind: "project", id: "maf", name: "MAF", totals: money(10000, 5000, 6000, 3500) }]);
    expect(workspace.body.total).toEqual(money(10000, 5000, 6100, 3600));
  });

  it("add an Area's projects and its other tasks into it, counting each task once", async () => {
    await request(app).post("/areas/work/budget/lines").send({ kind: "income", category: "Salary", budgeted: 5000 });
    const area = await request(app).get("/areas/work/budget");
    expect(area.body.parts.map((part: { kind: string; name: string }) => `${part.kind} ${part.name}`)).toEqual(["project Side gig", "task Course"]);
    expect(area.body.total).toEqual(money(5000, 0, 300, 50));
  });

  it("are for owners and Finance only (PERMISSIONS.md), and check every figure", async () => {
    const line = { kind: "income", category: "x", budgeted: 1 };
    await request(app).post("/workspaces/pmi/budget/lines").set(asFinance).send(line).expect(201);
    for (const other of [asStaff, asReader]) {
      expect((await request(app).get("/workspaces/pmi/budget").set(other)).status).toBe(404);
      expect((await request(app).post("/workspaces/pmi/budget/lines").set(other).send(line)).status).toBe(404);
    }
    for (const bad of [
      { kind: "loan", category: "x", budgeted: 1 },
      { kind: "income", category: "x", budgeted: -1 },
      { kind: "income", budgeted: 1 },
      { kind: "income", category: "x", budgeted: 1, programId: "trust" },
    ]) {
      expect((await request(app).post("/projects/maf/budget/lines").send(bad)).status).toBe(400);
    }
    const print = await request(app).post("/projects/maf/budget/lines").send({ kind: "expense", category: "Print", budgeted: 200 });
    const changed = await request(app).put(`/projects/maf/budget/lines/${print.body.id}`).send({ actual: 180, notes: "Two quotes" });
    expect(changed.body).toMatchObject({ category: "Print", budgeted: 200, actual: 180, notes: "Two quotes" });
    expect((await request(app).delete(`/projects/maf/budget/lines/${print.body.id}`)).status).toBe(204);
  });

  it("hide tasks' costs from those who can't see the budget, and let only them change costs", async () => {
    const costs = async (who: Record<string, string>) =>
      ((await request(app).get("/projects/maf/tasks").set(who)).body as { id: string; estimatedCost: number | null }[]).find((task) => task.id === "hall")?.estimatedCost;
    expect(await costs(asFinance)).toBe(4000);
    expect(await costs(asStaff)).toBeNull();
    expect(await costs(asReader)).toBeNull();
    // Finance changes costs only; Staff change everything else.
    await request(app).put("/projects/maf/tasks/hall").set(asFinance).send({ actualCost: 3600 }).expect(200);
    expect((await request(app).put("/projects/maf/tasks/hall").set(asFinance).send({ name: "Hall" })).status).toBe(403);
    expect((await request(app).put("/projects/maf/tasks/hall").set(asStaff).send({ actualCost: 1 })).status).toBe(404);
    await request(app).put("/projects/maf/tasks/hall").set(asStaff).send({ name: "Book the big hall" }).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#hall")).toMatchObject({ name: "Book the big hall", actualCost: 3600 });
  });

  it("count a project filed under two Areas once on Home, and say where every line is", async () => {
    resetTable([
      ...allItems().map((item) => (item.sk === "PROJECT#side" ? { ...item, areaIds: ["work", "life"] } : item)),
      { pk: `USER#${ME}`, sk: "AREA#life", type: "AREA", name: "Life" },
      { pk: `USER#${ME}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" },
    ]);
    await request(app).post("/areas/work/budget/lines").send({ kind: "income", category: "Salary", budgeted: 5000, actual: 2500 });
    // In each Area's own dashboard it counts in both.
    expect((await request(app).get("/areas/life/budget")).body.total).toEqual(money(0, 0, 300, 0));
    const home = (await request(app).get("/homes/me/budget")).body;
    expect(home.parts.map((part: { kind: string; name: string }) => `${part.kind} ${part.name}`)).toEqual(["area Life", "area Work", "workspace PMI"]);
    // Side gig counts in Work, its first Area, only.
    expect(home.parts[0].totals).toEqual(money(0, 0, 0, 0));
    expect(home.total).toEqual(money(5000, 2500, 5500, 3550));
    expect(home.placed.map((row: { category: string; where: { name: string } }) => `${row.category} @ ${row.where.name}`)).toEqual([
      "Salary @ Work",
      "Gear @ Side gig",
      "Course @ Work",
      "Book the hall @ Peter and the Wolf",
      "Website @ MAF",
    ]);
  });

  it("add up on Home: Areas, then Workspaces whose budget the person sees, each counted once", async () => {
    // MAF is filed under Work too; it counts once, in PMI.
    resetTable([...allItems(), { pk: `USER#${ME}`, sk: "PROJECT_MEMBERSHIP#maf", type: "PROJECT_MEMBERSHIP", areaIds: ["work"] }, { pk: `USER#${ME}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" }]);
    const home = (await request(app).get("/homes/me/budget")).body;
    expect(home.parts.map((part: { kind: string; name: string }) => `${part.kind} ${part.name}`)).toEqual(["area Work", "workspace PMI"]);
    expect(home.total).toEqual(money(0, 0, 5500, 3550));
    // Staff see no Workspace budgets on their Home.
    resetTable([...allItems(), { pk: "USER#sam", sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" }]);
    expect((await request(app).get("/homes/me/budget").set(asStaff)).body.parts).toEqual([]);
  });

  it("drops a deleted program's lines and leaves its tasks in the project", async () => {
    await request(app).post("/projects/maf/budget/lines").send({ kind: "income", category: "Grant", budgeted: 10000, programId: "wolf" });
    await request(app).delete("/projects/maf/tracker/wolf");
    expect(allItems().some((item) => item.type === "BUDGET_LINE")).toBe(false);
    expect(allItems().find((item) => item.sk === "TASK#hall")?.programId).toBeUndefined();
  });

  it("are out of an agent's reach", async () => {
    resetTable([...allItems(), { pk: `USER#${ME}`, sk: "DELEGATE#agent", type: "DELEGATE" }]);
    expect((await request(app).get("/areas/work/budget").set(TEST_ACTOR_HEADER, "agent")).status).toBe(403);
  });
});

describe("task costs and programs", () => {
  it("are set on a task, and a program must be on its project's tracker", async () => {
    const set = await request(app).put("/projects/maf/tasks/call").send({ estimatedCost: 20, programId: "wolf" });
    expect(set.body).toMatchObject({ estimatedCost: 20, actualCost: null, programId: "wolf" });
    expect((await request(app).put("/projects/maf/tasks/call").send({ programId: "trust" })).status).toBe(400);
    expect((await request(app).put("/projects/maf/tasks/call").send({ actualCost: -5 })).status).toBe(400);
    expect((await request(app).put("/tasks/course").send({ programId: "wolf" })).status).toBe(400);
  });

  it("can be marked unknown, which an estimate answers", async () => {
    const unknown = await request(app).put("/projects/maf/tasks/call").send({ costUnknown: true });
    expect(unknown.body).toMatchObject({ costUnknown: true, estimatedCost: null });
    expect((await request(app).put("/projects/maf/tasks/call").send({ estimatedCost: 450 })).body).toMatchObject({ costUnknown: false, estimatedCost: 450 });
    expect((await request(app).put("/projects/maf/tasks/call").send({ costUnknown: "maybe" })).status).toBe(400);
  });

  it("show in every budget above them as questions, with no amounts, until answered", async () => {
    resetTable([...allItems(), { pk: `USER#${ME}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" }]);
    await request(app).put("/projects/maf/tasks/call").send({ costUnknown: true }).expect(200);
    const unknownIn = async (path: string) =>
      ((await request(app).get(path)).body.placed as { category: string; costUnknown?: boolean; budgeted: number }[]).filter((row) => row.costUnknown);
    for (const path of ["/projects/maf/budget", "/workspaces/pmi/budget", "/homes/me/budget"]) {
      expect(await unknownIn(path)).toEqual([expect.objectContaining({ taskId: "call", budgeted: 0, actual: null })]);
    }
    const before = (await request(app).get("/projects/maf/budget")).body.total;
    await request(app).put("/projects/maf/tasks/call").send({ estimatedCost: 450 }).expect(200);
    expect(await unknownIn("/projects/maf/budget")).toEqual([]);
    expect((await request(app).get("/projects/maf/budget")).body.total.expense.budgeted).toBe(before.expense.budgeted + 450);
  });
});

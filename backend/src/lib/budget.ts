import { can, projectRole } from "./project-roles";
import { sharedProjectsOf } from "./shared-projects";
import { listWorkspaces } from "./workspaces";
import { randomUUID } from "crypto";
import { BUDGET_LINE_KINDS, type Budget, type BudgetLine, type BudgetLineInput, type BudgetPart, type BudgetTotals } from "life-dashboard-shared-types";
import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertNonNegativeNumber, assertOneOf } from "../http/request-body";
import { type Space, spaceFrom } from "./spaces";

/**
 * Budgets (BUDGETS.md): income and expense lines on an Area, project,
 * Workspace or program, and totals that add up what's under each.
 */
const MAX_TEXT_LENGTH = 500;

function toBudgetLine(space: Space, item: TableItem): BudgetLine {
  return {
    id: space.budget.idOf(item),
    kind: item.kind as BudgetLine["kind"],
    category: item.category as string,
    budgeted: item.budgeted as number,
    actual: (item.actual as number | undefined) ?? null,
    notes: (item.notes as string | undefined) ?? null,
    programId: (item.programId as string | undefined) ?? null,
    position: item.position as number,
  };
}

function optionalText(value: unknown, field: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.length > MAX_TEXT_LENGTH) throw badRequest(`${field} must be text of at most ${MAX_TEXT_LENGTH} characters`);
  return value.trim() || null;
}

/** A program is a Programs row on the space's own tracker. */
async function assertProgramIn(space: Space, programId: unknown): Promise<void> {
  if (programId === undefined || programId === null) return;
  const row = typeof programId === "string" ? await getItem(space.pk, space.tracker.for(programId)) : undefined;
  if (row?.tab !== "programs") throw badRequest("programId must be a program on this tracker");
}

/** The fields a line takes, checked; absent ones stay absent, null clears. */
async function validFields(space: Space, input: BudgetLineInput): Promise<Record<string, unknown>> {
  assertOneOf(input.kind, BUDGET_LINE_KINDS, "kind");
  assertNonNegativeNumber(input.budgeted, "budgeted");
  assertNonNegativeNumber(input.actual ?? undefined, "actual");
  assertNonNegativeNumber(input.position, "position");
  await assertProgramIn(space, input.programId);
  const category = optionalText(input.category, "category");
  if (category === null) throw badRequest("A line needs a category");
  return {
    kind: input.kind,
    category,
    budgeted: input.budgeted,
    actual: input.actual,
    notes: optionalText(input.notes, "notes"),
    programId: input.programId,
    position: input.position,
  };
}

export async function budgetLines(space: Space): Promise<BudgetLine[]> {
  const lines = (await queryByPk(space.pk, space.budget.prefix)).map((item) => toBudgetLine(space, item));
  return lines.sort((a, b) => BUDGET_LINE_KINDS.indexOf(a.kind) - BUDGET_LINE_KINDS.indexOf(b.kind) || a.position - b.position);
}

export async function addBudgetLine(space: Space, userId: string, input: BudgetLineInput): Promise<BudgetLine> {
  const fields = await validFields(space, input);
  if (!fields.kind || !fields.category || fields.budgeted === undefined) throw badRequest("kind, category and budgeted are required");
  const now = new Date().toISOString();
  const item: TableItem = {
    pk: space.pk,
    sk: space.budget.for(randomUUID()),
    type: "BUDGET_LINE",
    ...fields,
    position: fields.position ?? (await queryByPk(space.pk, space.budget.prefix)).length,
    createdBy: userId,
    createdAt: now,
    updatedBy: userId,
    updatedAt: now,
  };
  await putItem(item);
  return toBudgetLine(space, item);
}

export async function updateBudgetLine(space: Space, userId: string, lineId: string, input: BudgetLineInput): Promise<BudgetLine> {
  const fields = Object.fromEntries(Object.entries(await validFields(space, input)).filter(([, value]) => value !== undefined));
  const updated = await updateItem(space.pk, space.budget.for(lineId), { ...fields, updatedBy: userId, updatedAt: new Date().toISOString() }, { type: "BUDGET_LINE" });
  if (!updated) throw notFound("Budget line");
  return toBudgetLine(space, updated);
}

export async function deleteBudgetLine(space: Space, lineId: string): Promise<void> {
  if (!(await deleteItem(space.pk, space.budget.for(lineId)))) throw notFound("Budget line");
}

/**
 * Forgets programs whose tracker rows are gone: their budget lines go, and
 * their tasks stay in the project, in no program.
 */
export async function forgetPrograms(space: Space, programIds: string[]): Promise<void> {
  if (programIds.length === 0) return;
  const gone = new Set(programIds);
  const lines = (await queryByPk(space.pk, space.budget.prefix)).filter((line) => gone.has(line.programId as string));
  const tasks = space.kind === "project" ? (await projectTasks(space)).filter((task) => gone.has(task.programId as string)) : [];
  await Promise.all([...lines.map((line) => deleteItem(line.pk, line.sk)), ...tasks.map((task) => updateItem(task.pk, task.sk, { programId: null }))]);
}

// Adding up.

const noMoney = (): BudgetTotals => ({ income: { budgeted: 0, actual: 0 }, expense: { budgeted: 0, actual: 0 } });

function sum(all: BudgetTotals[]): BudgetTotals {
  const total = noMoney();
  for (const totals of all) {
    for (const kind of BUDGET_LINE_KINDS) {
      total[kind].budgeted += totals[kind].budgeted;
      total[kind].actual += totals[kind].actual;
    }
  }
  return total;
}

function linesTotal(lines: BudgetLine[]): BudgetTotals {
  const total = noMoney();
  for (const line of lines) {
    total[line.kind].budgeted += line.budgeted;
    total[line.kind].actual += line.actual ?? 0;
  }
  return total;
}

/** A task's costs are an expense: estimated is budgeted, actual is spent. */
function taskTotal(task: TableItem): BudgetTotals {
  const total = noMoney();
  total.expense.budgeted = (task.estimatedCost as number | undefined) ?? 0;
  total.expense.actual = (task.actualCost as number | undefined) ?? 0;
  return total;
}

const hasCost = (task: TableItem) => task.estimatedCost !== undefined || task.actualCost !== undefined;

function taskParts(tasks: TableItem[]): BudgetPart[] {
  return tasks.filter(hasCost).map((task) => ({ kind: "task", id: sortKeys.task.idOf(task), name: task.name as string, totals: taskTotal(task) }));
}

function budgetOf(lines: BudgetLine[], parts: BudgetPart[]): Budget {
  return { lines, parts, total: sum([linesTotal(lines), ...parts.map((part) => part.totals)]) };
}

/** A project's tasks: all of a shared Project's partition's, or the owner's that are in it. */
async function projectTasks(space: Space): Promise<TableItem[]> {
  const tasks = await queryByPk(space.pk, sortKeys.task.prefix);
  return space.ownerId ? tasks.filter((task) => task.projectId === space.id) : tasks;
}

/** A program's budget: its own lines and, on a project, its tasks' costs. */
export async function programBudget(space: Space, programId: string): Promise<Budget> {
  const row = await getItem(space.pk, space.tracker.for(programId));
  if (row?.tab !== "programs") throw notFound("Program");
  const lines = (await budgetLines(space)).filter((line) => line.programId === programId);
  const tasks = space.kind === "project" ? (await projectTasks(space)).filter((task) => task.programId === programId) : [];
  return budgetOf(lines, taskParts(tasks));
}

/** A space's own lines, and its programs as parts, each with its lines (and tasks, on a project). */
async function withPrograms(space: Space, tasks: TableItem[]): Promise<{ lines: BudgetLine[]; programs: BudgetPart[] }> {
  const all = await budgetLines(space);
  const rows = (await queryByPk(space.pk, space.tracker.prefix)).filter((row) => row.tab === "programs");
  const programs = rows.map((row): BudgetPart => {
    const id = space.tracker.idOf(row);
    const own = linesTotal(all.filter((line) => line.programId === id));
    const ofTasks = tasks.filter((task) => task.programId === id).map(taskTotal);
    return { kind: "program", id, name: (row.cells as Record<string, string> | undefined)?.name ?? "Program", totals: sum([own, ...ofTasks]) };
  });
  return { lines: all.filter((line) => !line.programId), programs };
}

/** A project's: its own lines, its programs, and its tasks outside any program. */
export async function projectBudget(space: Space): Promise<Budget> {
  const tasks = await projectTasks(space);
  const { lines, programs } = await withPrograms(space, tasks);
  return budgetOf(lines, [...programs, ...taskParts(tasks.filter((task) => !task.programId))]);
}

/** A Workspace's: its own lines, its tracker's programs, and its Projects. */
export async function workspaceBudget(space: Space): Promise<Budget> {
  const { lines, programs } = await withPrograms(space, []);
  const listings = await queryByPk(workspacePk(space.id), sortKeys.project.prefix);
  const projects = await Promise.all(
    listings.map(async (listing): Promise<BudgetPart> => {
      const id = sortKeys.project.idOf(listing);
      return { kind: "project", id, name: listing.name as string, totals: (await projectBudget(spaceFrom({ kind: "project", id, ownerId: null }))).total };
    }),
  );
  return budgetOf(lines, [...programs, ...projects]);
}

/**
 * An Area's: its own lines, the projects filed under it (the owner's
 * personal ones, and shared ones they filed there whose budget their role
 * sees), and its tasks in none of those projects. `withShared: false`
 * leaves shared ones out, for Home, which counts them once on their own.
 */
export async function areaBudget(space: Space, { withShared = true } = {}): Promise<Budget> {
  const ownerId = space.ownerId as string;
  const inArea = (item: TableItem) => ((item.areaIds as string[] | undefined) ?? []).includes(space.id);
  const personal = (await queryByPk(userPk(ownerId), sortKeys.project.prefix)).filter(inArea);
  const filed = withShared ? (await queryByPk(userPk(ownerId), sortKeys.projectMembership.prefix)).filter(inArea).map((item) => sortKeys.projectMembership.idOf(item)) : [];
  const sharedIds = (await Promise.all(filed.map(async (id) => (can(await projectRole(id, ownerId), "budget", "view") ? id : null)))).filter((id): id is string => id !== null);
  const projects = await Promise.all([
    ...personal.map(async (project): Promise<BudgetPart> => {
      const id = sortKeys.project.idOf(project);
      return { kind: "project", id, name: project.name as string, totals: (await projectBudget(spaceFrom({ kind: "project", id, ownerId }))).total };
    }),
    ...sharedIds.map(async (id): Promise<BudgetPart | null> => {
      const metadata = await getItem(projectPk(id), METADATA_SK);
      if (!metadata) return null;
      return { kind: "project", id, name: metadata.name as string, totals: (await projectBudget(spaceFrom({ kind: "project", id, ownerId: null }))).total };
    }),
  ]);
  const projectParts = projects.filter((part): part is BudgetPart => part !== null);
  const counted = new Set([...projectParts.map((part) => part.id), ...filed]);
  const tasks = (await queryByPk(userPk(ownerId), sortKeys.task.prefix)).filter((task) => inArea(task) && !counted.has(task.projectId as string));
  return budgetOf(await budgetLines(space), [...projectParts, ...taskParts(tasks)]);
}

/**
 * Home's budget (HOME.md): everything the person can see, each counted
 * once. Their Areas (without shared Projects), personal projects in no
 * Area, then every Workspace and shared Project outside one whose budget
 * their role sees.
 */
export async function homeBudget(userId: string): Promise<Budget> {
  const pk = userPk(userId);
  const [areas, personal, shared, workspaces] = await Promise.all([
    queryByPk(pk, sortKeys.area.prefix),
    queryByPk(pk, sortKeys.project.prefix),
    sharedProjectsOf(userId),
    listWorkspaces(userId),
  ]);
  const parts = await Promise.all([
    ...areas.map(async (area): Promise<BudgetPart> => {
      const id = sortKeys.area.idOf(area);
      return { kind: "area", id, name: area.name as string, totals: (await areaBudget(spaceFrom({ kind: "area", id, ownerId: userId }), { withShared: false })).total };
    }),
    ...personal
      .filter((project) => !((project.areaIds as string[] | undefined) ?? []).length)
      .map(async (project): Promise<BudgetPart> => {
        const id = sortKeys.project.idOf(project);
        return { kind: "project", id, name: project.name as string, totals: (await projectBudget(spaceFrom({ kind: "project", id, ownerId: userId }))).total };
      }),
    ...workspaces
      .filter((workspace) => can(workspace.role, "budget", "view"))
      .map(async (workspace): Promise<BudgetPart> => ({
        kind: "workspace",
        id: workspace.id,
        name: workspace.name as string,
        totals: (await workspaceBudget(spaceFrom({ kind: "workspace", id: workspace.id, ownerId: null }))).total,
      })),
    ...shared
      .filter(({ metadata, role }) => !metadata.workspaceId && can(role, "budget", "view"))
      .map(async ({ projectId, metadata }): Promise<BudgetPart> => ({
        kind: "project",
        id: projectId,
        name: metadata.name as string,
        totals: (await projectBudget(spaceFrom({ kind: "project", id: projectId, ownerId: null }))).total,
      })),
  ]);
  return budgetOf([], parts);
}

/** The budget a space's dashboard shows. */
export function spaceBudget(space: Space): Promise<Budget> {
  if (space.kind === "workspace") return workspaceBudget(space);
  if (space.kind === "area") return areaBudget(space);
  return projectBudget(space);
}

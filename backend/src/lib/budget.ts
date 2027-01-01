import { mayFileUnderArea } from "life-dashboard-task-rules";
import { activeAreas } from "./areas";
import { can, projectRole } from "./project-roles";
import { sharedProjectsOf } from "./shared-projects";
import { listWorkspaces } from "./workspaces";
import { randomUUID } from "crypto";
import { BUDGET_LINE_KINDS, type Budget, type BudgetLine, type BudgetLineInput, type BudgetPart, type BudgetPlace, type BudgetTotals, type PlacedBudgetLine } from "life-dashboard-shared-types";
import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertNonNegativeNumber, assertOneOf } from "../http/request-body";
import { type Space, spaceFrom } from "./spaces";
import { queryTasks } from "./task-items";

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

const placeLines = (lines: BudgetLine[], where: BudgetPlace): PlacedBudgetLine[] =>
  lines.map(({ kind, category, budgeted, actual }) => ({ kind, category, budgeted, actual, where }));

/** Each task with a cost, and each whose cost is unknown (no amounts, for the Budget page's questions). */
const placeTasks = (tasks: TableItem[], where: BudgetPlace): PlacedBudgetLine[] =>
  tasks
    .filter((task) => hasCost(task) || task.costUnknown === true)
    .map((task) => ({
      kind: "expense",
      category: task.name as string,
      budgeted: (task.estimatedCost as number | undefined) ?? 0,
      actual: (task.actualCost as number | undefined) ?? null,
      where,
      taskId: sortKeys.task.idOf(task),
      ...(task.costUnknown === true && { costUnknown: true }),
    }));

function budgetOf(lines: BudgetLine[], parts: BudgetPart[], placed: PlacedBudgetLine[]): Budget {
  return { lines, parts, total: sum([linesTotal(lines), ...parts.map((part) => part.totals)]), placed };
}

/** A space's budget as a part of the one above it. */
const partOf = (kind: BudgetPart["kind"], id: string, name: string, budget: Budget): BudgetPart => ({ kind, id, name, totals: budget.total });

/** A project's tasks: all of a shared Project's partition's, or the owner's that are in it. */
async function projectTasks(space: Space): Promise<TableItem[]> {
  const tasks = await queryTasks(space.pk);
  return space.ownerId ? tasks.filter((task) => task.projectId === space.id) : tasks;
}

/** A program's budget: its own lines and, on a project, its tasks' costs. */
export async function programBudget(space: Space, programId: string): Promise<Budget> {
  const row = await getItem(space.pk, space.tracker.for(programId));
  if (row?.tab !== "programs") throw notFound("Program");
  const where: BudgetPlace = { kind: "program", id: programId, name: (row.cells as Record<string, string> | undefined)?.name ?? "Program" };
  const lines = (await budgetLines(space)).filter((line) => line.programId === programId);
  const tasks = space.kind === "project" ? (await projectTasks(space)).filter((task) => task.programId === programId) : [];
  return budgetOf(lines, taskParts(tasks), [...placeLines(lines, where), ...placeTasks(tasks, where)]);
}

/** A space's own lines, and its programs as parts, each with its lines (and tasks, on a project). */
async function withPrograms(space: Space, tasks: TableItem[]): Promise<{ lines: BudgetLine[]; programs: BudgetPart[]; placed: PlacedBudgetLine[] }> {
  const all = await budgetLines(space);
  const rows = (await queryByPk(space.pk, space.tracker.prefix)).filter((row) => row.tab === "programs");
  const placed: PlacedBudgetLine[] = [];
  const programs = rows.map((row): BudgetPart => {
    const where: BudgetPlace = { kind: "program", id: space.tracker.idOf(row), name: (row.cells as Record<string, string> | undefined)?.name ?? "Program" };
    const own = all.filter((line) => line.programId === where.id);
    const ofTasks = tasks.filter((task) => task.programId === where.id);
    placed.push(...placeLines(own, where), ...placeTasks(ofTasks, where));
    return { kind: "program", id: where.id, name: where.name, totals: sum([linesTotal(own), ...ofTasks.map(taskTotal)]) };
  });
  return { lines: all.filter((line) => !line.programId), programs, placed };
}

/** A project's: its own lines, its programs, and its tasks outside any program. */
export async function projectBudget(space: Space, name?: string): Promise<Budget> {
  const where: BudgetPlace = { kind: "project", id: space.id, name: name ?? (await spaceName(space)) };
  const tasks = await projectTasks(space);
  const loose = tasks.filter((task) => !task.programId);
  const { lines, programs, placed } = await withPrograms(space, tasks);
  return budgetOf(lines, [...programs, ...taskParts(loose)], [...placeLines(lines, where), ...placed, ...placeTasks(loose, where)]);
}

/** A Workspace's: its own lines, its tracker's programs, and the Projects whose budget the viewer sees. */
export async function workspaceBudget(space: Space, viewerId: string, name?: string): Promise<Budget> {
  const where: BudgetPlace = { kind: "workspace", id: space.id, name: name ?? (await spaceName(space)) };
  const { lines, programs, placed } = await withPrograms(space, []);
  const listings = await queryByPk(workspacePk(space.id), sortKeys.project.prefix);
  const roles = await Promise.all(listings.map((listing) => projectRole(sortKeys.project.idOf(listing), viewerId)));
  const projects = await Promise.all(
    listings
      .filter((_listing, index) => can(roles[index], "budget", "view"))
      .map(async (listing) => {
        const id = sortKeys.project.idOf(listing);
        return { id, name: listing.name as string, budget: await projectBudget(spaceFrom({ kind: "project", id, ownerId: null }), listing.name as string) };
      }),
  );
  return budgetOf(
    lines,
    [...programs, ...projects.map(({ id, name, budget }) => partOf("project", id, name, budget))],
    [...placeLines(lines, where), ...placed, ...projects.flatMap(({ budget }) => budget.placed)],
  );
}

/** A space's name, from its item: an Area's or personal project's in its owner's partition, or a shared one's metadata. */
async function spaceName(space: Space): Promise<string> {
  const item = space.ownerId
    ? await getItem(userPk(space.ownerId), space.kind === "area" ? sortKeys.area.for(space.id) : sortKeys.project.for(space.id))
    : await getItem(space.pk, METADATA_SK);
  return (item?.name as string | undefined) ?? "";
}

interface AreaOptions {
  /** False leaves shared Projects out, for Home, which counts them once on their own. */
  withShared?: boolean;
  /** True counts a project or task filed under several Areas in its first Area only, for Home. */
  firstAreaOnly?: boolean;
}

/**
 * An Area's: its own lines, the projects filed under it (the owner's
 * personal ones, and shared ones they filed there whose budget their role
 * sees), and its tasks in none of those projects.
 */
export async function areaBudget(space: Space, { withShared = true, firstAreaOnly = false }: AreaOptions = {}, name?: string): Promise<Budget> {
  const ownerId = space.ownerId as string;
  const where: BudgetPlace = { kind: "area", id: space.id, name: name ?? (await spaceName(space)) };
  const inArea = (item: TableItem) => {
    const areaIds = (item.areaIds as string[] | undefined) ?? [];
    return firstAreaOnly ? areaIds[0] === space.id : areaIds.includes(space.id);
  };
  const allPersonal = await queryByPk(userPk(ownerId), sortKeys.project.prefix);
  const personal = allPersonal.filter(inArea);
  const filed = withShared ? (await queryByPk(userPk(ownerId), sortKeys.projectMembership.prefix)).filter(inArea).map((item) => sortKeys.projectMembership.idOf(item)) : [];
  const shared = await Promise.all(
    filed.map(async (id) => {
      const metadata = await getItem(projectPk(id), METADATA_SK);
      // A Workspace's Project is never filed under an Area (AREAS.md, Filing).
      return metadata && mayFileUnderArea(metadata as { workspaceId?: string }) && can(await projectRole(id, ownerId), "budget", "view") ? { id, metadata } : null;
    }),
  );
  const projects = await Promise.all([
    ...personal.map(async (project) => {
      const id = sortKeys.project.idOf(project);
      return { id, name: project.name as string, budget: await projectBudget(spaceFrom({ kind: "project", id, ownerId }), project.name as string) };
    }),
    ...shared
      .filter((each) => each !== null)
      .map(async ({ id, metadata }) => ({ id, name: metadata.name as string, budget: await projectBudget(spaceFrom({ kind: "project", id, ownerId: null }), metadata.name as string) })),
  ]);
  const found = projects.filter((project): project is NonNullable<typeof project> => project !== null);
  // A project under this Area that's counted in another (its first) still keeps its tasks out of this one.
  const filedHereToo = allPersonal.filter((project) => ((project.areaIds as string[] | undefined) ?? []).includes(space.id)).map((project) => sortKeys.project.idOf(project));
  const counted = new Set([...found.map((project) => project.id), ...filed, ...filedHereToo]);
  const tasks = (await queryTasks(userPk(ownerId))).filter((task) => inArea(task) && !counted.has(task.projectId as string));
  const lines = await budgetLines(space);
  return budgetOf(
    lines,
    [...found.map(({ id, name, budget }) => partOf("project", id, name, budget)), ...taskParts(tasks)],
    [...placeLines(lines, where), ...found.flatMap(({ budget }) => budget.placed), ...placeTasks(tasks, where)],
  );
}

/**
 * Home's budget (BUDGETS.md, Home's total): everything the person can
 * see, each counted once. Their Areas (a project or task under several
 * counted in its first, and shared Projects left to their own part),
 * personal projects in no Area, then every Workspace and every shared
 * Project outside one whose budget their role sees.
 */
export async function homeBudget(userId: string): Promise<Budget> {
  const pk = userPk(userId);
  const [areas, personal, shared, workspaces] = await Promise.all([
    activeAreas(userId),
    queryByPk(pk, sortKeys.project.prefix),
    sharedProjectsOf(userId),
    listWorkspaces(userId),
  ]);
  const parts = await Promise.all([
    ...areas.map(async (area) => {
      const id = sortKeys.area.idOf(area);
      const name = area.name as string;
      return partAndPlaced("area", id, name, await areaBudget(spaceFrom({ kind: "area", id, ownerId: userId }), { withShared: false, firstAreaOnly: true }, name));
    }),
    ...personal
      .filter((project) => !((project.areaIds as string[] | undefined) ?? []).length)
      .map(async (project) => {
        const id = sortKeys.project.idOf(project);
        const name = project.name as string;
        return partAndPlaced("project", id, name, await projectBudget(spaceFrom({ kind: "project", id, ownerId: userId }), name));
      }),
    ...workspaces
      .filter((workspace) => can(workspace.role, "budget", "view"))
      .map(async (workspace) => partAndPlaced("workspace", workspace.id, workspace.name as string, await workspaceBudget(spaceFrom({ kind: "workspace", id: workspace.id, ownerId: null }), userId, workspace.name as string))),
    ...shared
      .filter(({ metadata, role }) => !metadata.workspaceId && can(role, "budget", "view"))
      .map(async ({ projectId, metadata }) => partAndPlaced("project", projectId, metadata.name as string, await projectBudget(spaceFrom({ kind: "project", id: projectId, ownerId: null }), metadata.name as string))),
  ]);
  return budgetOf([], parts.map(({ part }) => part), parts.flatMap(({ placed }) => placed));
}

const partAndPlaced = (kind: BudgetPart["kind"], id: string, name: string, budget: Budget) => ({ part: partOf(kind, id, name, budget), placed: budget.placed });

/** The budget a space's dashboard shows the viewer. */
export function spaceBudget(space: Space, viewerId: string): Promise<Budget> {
  if (space.kind === "workspace") return workspaceBudget(space, viewerId);
  if (space.kind === "area") return areaBudget(space);
  return projectBudget(space);
}

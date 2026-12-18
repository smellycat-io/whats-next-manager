import { randomUUID } from "crypto";
import { OWNERSHIP_OPTIONS, TRACKER_TABS, TRACKER_TEMPLATE, type TrackerColumn, type TrackerRow, type TrackerRowInput, type TrackerTab, RETIRED_TRACKER_TAB } from "life-dashboard-shared-types";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem } from "../db/client";
import { badRequest, notFound } from "../http/errors";
import { type Need, type ProjectRole, assertMeets, meets } from "./project-roles";
import { assertOneOf } from "../http/request-body";
import { forgetPrograms } from "./budget";
import type { Space } from "./spaces";

/**
 * A space's project tracker (TRACKER.md): rows on three tabs, each a set
 * of cells by the template's column ids, in the space's partition.
 */
const MAX_CELL_LENGTH = 5000;
const MAX_LED_BY_LENGTH = 60;
/** An import's limit, well above any one client's tracker. */
export const MAX_IMPORT_ROWS = 500;

function columnsFor(tab: TrackerTab, ledBy: string | null): TrackerColumn[] {
  const template = TRACKER_TEMPLATE[tab];
  return ledBy ? (template.ledByColumns ?? template.columns) : template.columns;
}

function assertValidLedBy(tab: TrackerTab, ledBy: unknown): string | null {
  if (ledBy === undefined || ledBy === null || ledBy === "") return null;
  if (!TRACKER_TEMPLATE[tab].ledByColumns) throw badRequest(`The ${TRACKER_TEMPLATE[tab].label} tab has no section led by someone else`);
  if (typeof ledBy !== "string" || ledBy.trim().length > MAX_LED_BY_LENGTH) throw badRequest(`ledBy must be a name of at most ${MAX_LED_BY_LENGTH} characters`);
  return ledBy.trim();
}

/** Checks cells against the tab's columns; blank cells are dropped. */
function validCells(tab: TrackerTab, ledBy: string | null, cells: unknown): Record<string, string> {
  if (typeof cells !== "object" || cells === null || Array.isArray(cells)) throw badRequest("cells must be an object of column ids to text");
  const columns = new Map(columnsFor(tab, ledBy).map((column) => [column.id, column]));
  const valid: Record<string, string> = {};
  for (const [id, value] of Object.entries(cells as Record<string, unknown>)) {
    const column = columns.get(id);
    if (!column) throw badRequest(`${TRACKER_TEMPLATE[tab].label} has no column "${id}"`);
    if (typeof value !== "string" || value.length > MAX_CELL_LENGTH) throw badRequest(`${column.label} must be text of at most ${MAX_CELL_LENGTH} characters`);
    if (column.kind === "ownership") assertOneOf(value || undefined, OWNERSHIP_OPTIONS, column.label);
    if (value.trim()) valid[id] = value.trim();
  }
  return valid;
}

function optionalText(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > MAX_CELL_LENGTH) throw badRequest(`${field} must be text of at most ${MAX_CELL_LENGTH} characters`);
  return value.trim() || null;
}

export function toTrackerRow(space: Space, item: TableItem): TrackerRow {
  return {
    id: space.tracker.idOf(item),
    tab: item.tab as TrackerRow["tab"],
    ledBy: (item.ledBy as string | undefined) ?? null,
    position: item.position as number,
    cells: (item.cells as Record<string, string> | undefined) ?? {},
    clientAnswer: (item.clientAnswer as string | undefined) ?? null,
    taskId: (item.taskId as string | undefined) ?? null,
    updatedAt: item.updatedAt as string,
    updatedBy: item.updatedBy as string,
  };
}

/**
 * Refuses a change to a tab the role can't edit (PERMISSIONS.md): each tab
 * is a section. Someone who can't even see the tab is told it isn't there.
 */
export function assertCanEditTab(role: ProjectRole, tab: TrackerRow["tab"]): void {
  assertMeets(role, sectionOf(tab, "edit"));
}

/** A tab's section; a retired Operations row is a to-do waiting to move, so it goes with tasks. */
function sectionOf(tab: TrackerRow["tab"], level: "view" | "edit"): Need {
  return tab === RETIRED_TRACKER_TAB ? `tasks:${level}` : `${tab}:${level}`;
}

/** The rows of the tabs the role can see. */
export async function visibleTrackerRows(space: Space, role: ProjectRole): Promise<TrackerRow[]> {
  return (await trackerRows(space)).filter((row) => meets(role, sectionOf(row.tab, "view")));
}

/** Every row, by tab, then the client's own before others', then position. */
export async function trackerRows(space: Space): Promise<TrackerRow[]> {
  const rows = (await queryByPk(space.pk, space.tracker.prefix)).map((item) => toTrackerRow(space, item));
  // Retired Operations rows come last.
  const tabOrder = (row: TrackerRow) => (row.tab === RETIRED_TRACKER_TAB ? TRACKER_TABS.length : TRACKER_TABS.indexOf(row.tab));
  return rows.sort(
    (a, b) => tabOrder(a) - tabOrder(b) || Number(a.ledBy !== null) - Number(b.ledBy !== null) || (a.ledBy ?? "").localeCompare(b.ledBy ?? "") || a.position - b.position,
  );
}

function newRowItem(space: Space, userId: string, input: TrackerRowInput, position: number): TableItem {
  assertOneOf(input.tab, TRACKER_TABS, "tab");
  if (!input.tab) throw badRequest("tab is required");
  const ledBy = assertValidLedBy(input.tab, input.ledBy);
  const cells = validCells(input.tab, ledBy, input.cells ?? {});
  if (!cells.name) throw badRequest("A row needs a name");
  return {
    pk: space.pk,
    sk: space.tracker.for(randomUUID()),
    type: "TRACKER_ROW",
    tab: input.tab,
    ...(ledBy ? { ledBy } : {}),
    position: typeof input.position === "number" ? input.position : position,
    cells,
    updatedAt: new Date().toISOString(),
    updatedBy: userId,
  };
}

/** Adds a row at the end of its tab unless a position is given. */
export async function addTrackerRow(space: Space, userId: string, input: TrackerRowInput, role: ProjectRole): Promise<TrackerRow> {
  assertOneOf(input.tab, TRACKER_TABS, "tab");
  if (input.tab) assertCanEditTab(role, input.tab);
  const existing = await trackerRows(space);
  const item = newRowItem(space, userId, input, Math.max(0, ...existing.filter((row) => row.tab === input.tab).map((row) => row.position)) + 1);
  await putItem(item);
  return toTrackerRow(space, item);
}

/**
 * Replaces the whole tracker with `inputs`, in order: how a spreadsheet
 * or the PM agent's first draft comes in. Rows are checked before any is
 * deleted, so a bad import changes nothing.
 */
export async function replaceTracker(space: Space, userId: string, inputs: TrackerRowInput[], role: ProjectRole): Promise<TrackerRow[]> {
  TRACKER_TABS.forEach((tab) => assertCanEditTab(role, tab));
  if (!Array.isArray(inputs) || inputs.length > MAX_IMPORT_ROWS) throw badRequest(`rows must be a list of at most ${MAX_IMPORT_ROWS}`);
  const items = inputs.map((input, index) => newRowItem(space, userId, input, index + 1));
  const old = await queryByPk(space.pk, space.tracker.prefix);
  await Promise.all(old.map((item) => deleteItem(item.pk, item.sk)));
  await forgetPrograms(space, old.filter((item) => item.tab === "programs").map((item) => space.tracker.idOf(item)));
  await Promise.all(items.map((item) => putItem(item)));
  return trackerRows(space);
}

/** Changes a row; `cells` merges, and a blank cell clears that column. */
export async function updateTrackerRow(space: Space, userId: string, rowId: string, input: TrackerRowInput, role: ProjectRole): Promise<TrackerRow> {
  const sk = space.tracker.for(rowId);
  const current = await getItem(space.pk, sk);
  if (!current) throw notFound("Tracker row");
  const tab = current.tab as TrackerRow["tab"];
  assertCanEditTab(role, tab);
  if (tab === RETIRED_TRACKER_TAB) throw badRequest("Operations & To-Dos rows can only be moved to tasks or deleted");
  const ledBy = input.ledBy !== undefined ? assertValidLedBy(tab, input.ledBy) : ((current.ledBy as string | undefined) ?? null);
  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString(), updatedBy: userId, ledBy };
  if (input.cells !== undefined) {
    const blanks = Object.entries(input.cells ?? {}).filter(([, value]) => typeof value === "string" && !value.trim()).map(([id]) => id);
    const merged = { ...(current.cells as Record<string, string>), ...validCells(tab, ledBy, input.cells) };
    blanks.forEach((id) => delete merged[id]);
    if (!merged.name) throw badRequest("A row needs a name");
    updates.cells = merged;
  }
  if (input.position !== undefined) {
    if (typeof input.position !== "number" || !Number.isFinite(input.position)) throw badRequest("position must be a number");
    updates.position = input.position;
  }
  if (input.clientAnswer !== undefined) updates.clientAnswer = optionalText(input.clientAnswer, "clientAnswer");
  if (input.taskId !== undefined) updates.taskId = optionalText(input.taskId, "taskId");
  const updated = await updateItem(space.pk, sk, updates);
  if (!updated) throw notFound("Tracker row");
  return toTrackerRow(space, updated);
}

export async function deleteTrackerRow(space: Space, rowId: string, role: ProjectRole): Promise<void> {
  const current = await getItem(space.pk, space.tracker.for(rowId));
  if (!current) throw notFound("Tracker row");
  assertCanEditTab(role, current.tab as TrackerRow["tab"]);
  await deleteItem(space.pk, space.tracker.for(rowId));
  await forgetPrograms(space, [rowId]);
}

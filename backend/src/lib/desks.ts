import { randomUUID } from "crypto";
import type { Desk, DeskGap, DeskInput } from "life-dashboard-shared-types";
import { type TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem } from "../db/client";
import { METADATA_SK } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import { pickDefinedFields } from "../http/request-body";
import { hiddenDesks } from "./desk-access";
import { createDriveItem, driveItems, updateDriveItem } from "./drive";
import { spaceTasks, workspaceProjects } from "./space-tasks";
import { type Space, spaceFrom } from "./spaces";
import type { TaskTarget } from "./task-create";

/**
 * A Workspace's or project's desks (DESKS.md): standing areas of research,
 * each with a folder in Documents › Desks for its reports and the tasks
 * put on it. Areas and Home have none.
 */

const NAME_MAX = 80;
const COVERS_MAX = 2000;
/** The top folder every desk's own folder goes in. */
export const DESKS_FOLDER = "Desks";

function checked(input: DeskInput, creating: boolean): DeskInput {
  const fields = pickDefinedFields(input, ["name", "covers", "joinable"]);
  if (fields.joinable !== undefined && typeof fields.joinable !== "boolean") throw badRequest("joinable must be true or false");
  if (fields.name !== undefined || creating) {
    if (typeof fields.name !== "string" || !fields.name.trim()) throw badRequest("name is required");
    if (fields.name.length > NAME_MAX) throw badRequest(`name can be up to ${NAME_MAX} characters`);
    fields.name = fields.name.trim();
  }
  if (fields.covers !== undefined || creating) {
    const covers: unknown = fields.covers ?? "";
    if (typeof covers !== "string") throw badRequest("covers must be text");
    if (covers.length > COVERS_MAX) throw badRequest(`covers can be up to ${COVERS_MAX} characters`);
    fields.covers = covers.trim();
  }
  return fields;
}

function assertHasDesks(space: Space): void {
  if (space.kind !== "workspace" && space.kind !== "project") throw notFound("Desks");
}

/** Every task on any of the space's desks: a Workspace's are in its Projects. */
async function tasksOfSpace(space: Space, seenBy: readonly string[]): Promise<TableItem[]> {
  const projects = space.kind === "workspace" ? await workspaceProjects(space.id, seenBy) : [];
  return (await spaceTasks(space, projects)).map(({ task }) => task);
}

const gapsOf = (item: TableItem): DeskGap[] => (item.gaps as DeskGap[] | undefined) ?? [];

function toDesk(space: Space, item: TableItem, tasks: TableItem[]): Desk {
  const id = space.desks.idOf(item);
  return {
    id,
    name: item.name as string,
    covers: (item.covers as string | undefined) ?? "",
    space: { kind: space.kind as Desk["space"]["kind"], id: space.id },
    folderId: (item.folderId as string | undefined) ?? null,
    openTasks: tasks.filter((task) => task.deskId === id && !task.completed).length,
    gaps: gapsOf(item),
    gapsCheckedAt: (item.gapsCheckedAt as string | undefined) ?? null,
    openQuestions: gapsOf(item).filter((gap) => !gap.handledAt).length,
    joinable: item.joinable === true,
    createdBy: item.createdBy as string,
    createdAt: item.createdAt as string,
    updatedAt: item.updatedAt as string,
  };
}

export async function deskItem(space: Space, deskId: string): Promise<TableItem> {
  const item = await getItem(space.pk, space.desks.for(deskId));
  if (!item) throw notFound("Desk");
  return item;
}

/** The space's desks, by name, each counting the open tasks on it the person sees. */
export async function listDesks(space: Space, userId: string): Promise<Desk[]> {
  assertHasDesks(space);
  const [items, tasks, hidden] = await Promise.all([queryByPk(space.pk, space.desks.prefix), tasksOfSpace(space, [userId]), hiddenDesks(space, [userId])]);
  // A desk they aren't on isn't listed (desk-access.ts).
  const shown = items.filter((item) => !hidden.some((desk) => desk.sk === item.sk));
  return shown.map((item) => toDesk(space, item, tasks)).sort((a, b) => a.name.localeCompare(b.name));
}

async function assertNameFree(space: Space, name: string, deskId?: string): Promise<void> {
  const taken = (await queryByPk(space.pk, space.desks.prefix)).some((item) => space.desks.idOf(item) !== deskId && (item.name as string).toLowerCase() === name.toLowerCase());
  if (taken) throw conflict(`There's already a desk called ${name}`);
}

/** Documents › Desks, made the first time a desk needs it. */
async function desksFolder(space: Space, userId: string): Promise<string> {
  const existing = (await driveItems(space.drive)).find((item) => item.kind === "folder" && item.name === DESKS_FOLDER && !item.parentId);
  const folder = existing ?? (await createDriveItem(space.drive, userId, { kind: "folder", name: DESKS_FOLDER, parentId: null }));
  return space.drive.items.idOf(folder);
}

export async function addDesk(space: Space, userId: string, input: DeskInput): Promise<Desk> {
  assertHasDesks(space);
  const fields = checked(input, true);
  await assertNameFree(space, fields.name!);
  const folder = await createDriveItem(space.drive, userId, { kind: "folder", name: fields.name!, parentId: await desksFolder(space, userId) });
  const now = new Date().toISOString();
  const item: TableItem = { pk: space.pk, sk: space.desks.for(randomUUID()), type: "DESK", ...fields, folderId: space.drive.items.idOf(folder), createdBy: userId, createdAt: now, updatedAt: now };
  await putItem(item);
  return toDesk(space, item, []);
}

/** Renames it, and its folder with it, or changes what it covers. */
export async function updateDesk(space: Space, userId: string, deskId: string, input: DeskInput): Promise<Desk> {
  const before = await deskItem(space, deskId);
  const fields = checked(input, false);
  if (fields.name !== undefined && fields.name !== before.name) {
    await assertNameFree(space, fields.name, deskId);
    const folderId = before.folderId as string | undefined;
    // Someone may have deleted the folder by hand; the desk goes on without it.
    if (folderId) await updateDriveItem(space.drive, folderId, userId, { name: fields.name }).catch(() => undefined);
  }
  const item = (await updateItem(space.pk, space.desks.for(deskId), { ...fields, updatedAt: new Date().toISOString() }))!;
  return toDesk(space, item, await tasksOfSpace(space, [userId]));
}

/** How many gaps one check keeps, and how long each may be. */
const GAPS_MAX = 12;
const GAP_MAX_CHARS = 300;

/** Keeps a gap check's findings on the desk, in place of the last check's. */
export async function recordGaps(space: Space, deskId: string, findings: { text: string; kind: DeskGap["kind"] }[]): Promise<number> {
  await deskItem(space, deskId);
  const gaps: DeskGap[] = findings.slice(0, GAPS_MAX).map(({ text, kind }) => ({ id: randomUUID(), text: text.slice(0, GAP_MAX_CHARS), kind, handledAt: null }));
  await updateItem(space.pk, space.desks.for(deskId), { gaps, gapsCheckedAt: new Date().toISOString() });
  return gaps.length;
}

/** Marks a gap handled: someone chose Research it or Add a task. */
export async function handleGap(space: Space, userId: string, deskId: string, gapId: string): Promise<Desk> {
  const item = await deskItem(space, deskId);
  const gaps = gapsOf(item);
  if (!gaps.some((gap) => gap.id === gapId)) throw notFound("Gap");
  const now = new Date().toISOString();
  const updated = (await updateItem(space.pk, item.sk, { gaps: gaps.map((gap) => (gap.id === gapId ? { ...gap, handledAt: gap.handledAt ?? now } : gap)) }))!;
  return toDesk(space, updated, await tasksOfSpace(space, [userId]));
}

/** Deletes it once no task is on it, anyone's; its reports stay in Documents. */
export async function deleteDesk(space: Space, deskId: string): Promise<void> {
  await deskItem(space, deskId);
  if ((await tasksOfSpace(space, [])).some((task) => task.deskId === deskId)) throw conflict("Take its tasks off the desk first");
  await deleteItem(space.pk, space.desks.for(deskId));
}

/**
 * Checks a task's desk is one of its project's, or of that Project's
 * Workspace (DESKS.md, Tasks on a desk). Areas and loose tasks have none.
 */
export async function assertValidDesk(target: Pick<TaskTarget, "sharedProjectId" | "userId">, deskId: unknown, projectId: unknown): Promise<void> {
  if (deskId === undefined || deskId === null) return;
  if (typeof deskId !== "string" || typeof projectId !== "string") throw badRequest("A task needs a project to be on a desk");
  const project = spaceFrom({ kind: "project", id: projectId, ownerId: target.sharedProjectId ? null : target.userId });
  if (await getItem(project.pk, project.desks.for(deskId))) return;
  const workspaceId = target.sharedProjectId ? ((await getItem(projectPk(projectId), METADATA_SK))?.workspaceId as string | undefined) : undefined;
  const workspace = workspaceId && spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null });
  if (workspace && (await getItem(workspace.pk, workspace.desks.for(deskId)))) return;
  throw badRequest("deskId must be a desk of the task's project or its Workspace");
}

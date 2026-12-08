import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { SortKey } from "../db/keys";
import { badRequest, notFound } from "../http/errors";

/**
 * A space's Drive of context documents (AI-MANAGER.md): an Area's, a
 * personal project's, a shared Project's or a Workspace's. Its items sit
 * in the space's partition under one sort-key prefix.
 */
export interface Drive {
  pk: string;
  items: SortKey;
}

export const DRIVE_ITEM_KINDS = ["folder", "note"] as const;
export type DriveItemKind = (typeof DRIVE_ITEM_KINDS)[number];

/** DynamoDB items cap at 400 KB; a note's body stays well under it. */
export const NOTE_MAX_BYTES = 300_000;

/** An Area's or personal project's Drive, in the user's partition beside their other spaces'. */
export function personalDrive(userId: string, space: "area" | "project", spaceId: string): Drive {
  return { pk: userPk(userId), items: new SortKey(`DRIVE#${space}:${spaceId}#`) };
}

/** A shared Project's or Workspace's Drive, in its own partition. */
export function sharedDrive(pk: string): Drive {
  return { pk, items: new SortKey("DRIVE#") };
}

export function toDriveItem(drive: Drive, item: TableItem, withBody = false) {
  return {
    id: drive.items.idOf(item),
    kind: item.kind as DriveItemKind,
    name: item.name as string,
    parentId: (item.parentId as string | undefined) ?? null,
    createdBy: item.createdBy as string,
    createdAt: item.createdAt as string,
    updatedBy: item.updatedBy as string,
    updatedAt: item.updatedAt as string,
    ...(withBody && item.kind === "note" ? { body: (item.body as string | undefined) ?? "" } : {}),
  };
}

export function driveItems(drive: Drive): Promise<TableItem[]> {
  return queryByPk(drive.pk, drive.items.prefix);
}

export async function driveItem(drive: Drive, itemId: string): Promise<TableItem> {
  const item = await getItem(drive.pk, drive.items.for(itemId));
  if (!item) throw notFound("Item");
  return item;
}

export interface DriveItemFields {
  kind?: DriveItemKind;
  name?: string;
  parentId?: string | null;
  body?: string;
}

function nameFrom(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw badRequest("name is required");
  return name;
}

function assertValidBody(body: unknown): asserts body is string | undefined {
  if (body === undefined) return;
  if (typeof body !== "string") throw badRequest("body must be text");
  if (Buffer.byteLength(body) > NOTE_MAX_BYTES) throw badRequest(`A note can hold up to ${NOTE_MAX_BYTES / 1000} KB`);
}

/**
 * Checks `parentId` names a folder in the Drive (null is the root). When
 * moving `movingId`, also refuses moving a folder into itself or into
 * something inside it.
 */
async function assertValidParent(drive: Drive, parentId: string | null, movingId?: string): Promise<void> {
  for (let id = parentId; id; ) {
    if (id === movingId) throw badRequest("A folder can't go inside itself");
    const folder = await getItem(drive.pk, drive.items.for(id));
    if (folder?.kind !== "folder") throw badRequest("parentId must be a folder in this Drive");
    id = (folder.parentId as string | undefined) ?? null;
    if (!movingId) return;
  }
}

export async function createDriveItem(drive: Drive, userId: string, fields: DriveItemFields): Promise<TableItem> {
  if (!DRIVE_ITEM_KINDS.includes(fields.kind as DriveItemKind)) throw badRequest(`kind must be one of: ${DRIVE_ITEM_KINDS.join(", ")}`);
  const name = nameFrom(fields.name);
  const parentId = fields.parentId ?? null;
  await assertValidParent(drive, parentId);
  if (fields.kind === "folder" && fields.body !== undefined) throw badRequest("Only notes have a body");
  assertValidBody(fields.body);

  const now = new Date().toISOString();
  const item: TableItem = {
    pk: drive.pk,
    sk: drive.items.for(randomUUID()),
    type: "DRIVE_ITEM",
    kind: fields.kind,
    name,
    parentId: parentId ?? undefined,
    body: fields.kind === "note" ? (fields.body ?? "") : undefined,
    createdBy: userId,
    createdAt: now,
    updatedBy: userId,
    updatedAt: now,
  };
  await putItem(item);
  return item;
}

/** Renames, moves, or edits a note's body. */
export async function updateDriveItem(drive: Drive, itemId: string, userId: string, fields: DriveItemFields): Promise<TableItem> {
  const item = await driveItem(drive, itemId);
  const updates: Record<string, unknown> = { updatedBy: userId, updatedAt: new Date().toISOString() };
  if (fields.name !== undefined) updates.name = nameFrom(fields.name);
  if (fields.parentId !== undefined) {
    await assertValidParent(drive, fields.parentId, itemId);
    // null removes the attribute: back at the root.
    updates.parentId = fields.parentId;
  }
  if (fields.body !== undefined) {
    if (item.kind !== "note") throw badRequest("Only notes have a body");
    assertValidBody(fields.body);
    updates.body = fields.body;
  }
  return (await updateItem(drive.pk, item.sk, updates))!;
}

/** Deletes an item; a folder takes everything inside it along. */
export async function deleteDriveItem(drive: Drive, itemId: string): Promise<void> {
  const item = await driveItem(drive, itemId);
  const all = await driveItems(drive);
  const going = new Set([itemId]);
  // Parents before children isn't guaranteed, so sweep until nothing new joins.
  for (let grew = true; grew; ) {
    grew = false;
    for (const other of all) {
      const id = drive.items.idOf(other);
      if (!going.has(id) && going.has(other.parentId as string)) {
        going.add(id);
        grew = true;
      }
    }
  }
  await Promise.all([...going].map((id) => deleteItem(item.pk, drive.items.for(id))));
}

/** Deletes a whole Drive, when its space goes. */
export async function deleteDrive(drive: Drive): Promise<void> {
  await Promise.all((await driveItems(drive)).map((item) => deleteItem(item.pk, item.sk)));
}

/** Moves a whole Drive to another partition, as a project is shared or made personal; ids stay the same. */
export async function moveDrive(from: Drive, to: Drive): Promise<void> {
  const items = await driveItems(from);
  await Promise.all(items.map((item) => putItem({ ...item, pk: to.pk, sk: to.items.for(from.items.idOf(item)) })));
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

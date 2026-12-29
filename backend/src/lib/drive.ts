import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { SortKey } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import { deleteFiles, downloadUrl, fileKey, storedSize, uploadUrl, writeFile } from "../storage/files";
import type { DeskReport } from "life-dashboard-shared-types";

/**
 * A space's Drive of context documents (AI-MANAGER.md): an Area's, a
 * personal project's, a shared Project's or a Workspace's. Its items sit
 * in the space's partition under one sort-key prefix.
 */
export interface Drive {
  pk: string;
  items: SortKey;
}

export const DRIVE_ITEM_KINDS = ["folder", "note", "file"] as const;
export type DriveItemKind = (typeof DRIVE_ITEM_KINDS)[number];
// Files arrive through uploads (startUpload), not createDriveItem.
const CREATABLE_KINDS: readonly DriveItemKind[] = ["folder", "note"];

/** The largest file a Drive takes, to start with. */
export const FILE_MAX_BYTES = 50 * 1024 * 1024;

// Opened in the browser rather than saved. Not SVG or HTML, which can carry scripts.
const SHOWN_INLINE = /^(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain)$/;

/** DynamoDB items cap at 400 KB; a note's body stays well under it. */
export const NOTE_MAX_BYTES = 300_000;

/** An Area's, personal project's or Home's Drive, in the user's partition beside their other spaces'. */
export function personalDrive(userId: string, space: "area" | "project" | "home", spaceId: string): Drive {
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
    // An archived chat transcript (SPACES.md): it can be moved or deleted, not edited.
    ...(item.readOnly === true ? { readOnly: true } : {}),
    ...(item.kind === "file" ? { mimeType: item.mimeType as string, size: item.size as number, uploadState: item.uploadState as "uploading" | "ready" } : {}),
    // A desk's report (DESKS.md, How it works).
    ...(typeof item.deskId === "string" ? { report: { deskId: item.deskId, summary: (item.summary as DeskReport["summary"] | undefined) ?? [], sources: (item.sources as DeskReport["sources"] | undefined) ?? [], jobsUsed: (item.jobsUsed as number | null | undefined) ?? null } } : {}),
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

/** A read-only note, as an archived chat transcript is (SPACES.md). */
export async function createReadOnlyNote(drive: Drive, userId: string, fields: { name: string; parentId: string | null; body: string }): Promise<TableItem> {
  assertValidBody(fields.body);
  return newItem(drive, userId, { ...fields, kind: "note" }, { body: fields.body, readOnly: true });
}

/** Makes a note or folder; `id` is one promised earlier (a folder the manager proposed). */
export async function createDriveItem(drive: Drive, userId: string, fields: DriveItemFields, id: string = randomUUID()): Promise<TableItem> {
  if (!CREATABLE_KINDS.includes(fields.kind as DriveItemKind)) throw badRequest(`kind must be one of: ${CREATABLE_KINDS.join(", ")}`);
  if (fields.kind === "folder" && fields.body !== undefined) throw badRequest("Only notes have a body");
  assertValidBody(fields.body);
  return newItem(drive, userId, fields, { body: fields.kind === "note" ? (fields.body ?? "") : undefined }, id);
}

/** Writes a new item of `fields.kind` under a checked parent, with `extra` attributes. */
async function newItem(drive: Drive, userId: string, fields: DriveItemFields, extra: Record<string, unknown>, id: string = randomUUID()): Promise<TableItem> {
  const name = nameFrom(fields.name);
  const parentId = fields.parentId ?? null;
  await assertValidParent(drive, parentId);

  const now = new Date().toISOString();
  const item: TableItem = {
    pk: drive.pk,
    sk: drive.items.for(id),
    type: "DRIVE_ITEM",
    kind: fields.kind,
    name,
    parentId: parentId ?? undefined,
    createdBy: userId,
    createdAt: now,
    updatedBy: userId,
    updatedAt: now,
    ...extra,
  };
  await putItem(item);
  return item;
}

export interface UploadFields {
  name?: string;
  parentId?: string | null;
  mimeType?: string;
  size?: number;
}

/**
 * Starts uploading a file: its item, marked uploading, and the URL the
 * browser PUTs it to. finishUpload marks it ready once S3 has it.
 */
export async function startUpload(drive: Drive, userId: string, fields: UploadFields): Promise<{ item: TableItem; uploadUrl: string }> {
  const { mimeType, size } = fields;
  if (typeof mimeType !== "string" || !mimeType) throw badRequest("mimeType is required");
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1) throw badRequest("size must be a whole number of bytes");
  if (size > FILE_MAX_BYTES) throw badRequest(`A file can be up to ${FILE_MAX_BYTES / 1024 / 1024} MB`);

  const item = await newItem(drive, userId, { ...fields, kind: "file" }, { mimeType, size, uploadState: "uploading" });
  return { item, uploadUrl: await uploadUrl(fileKey(drive.items.idOf(item)), mimeType) };
}

/** Adds a file the server already has the bytes of, ready at once, such as one unzipped by the AI manager. */
export async function addStoredFile(drive: Drive, userId: string, fields: { name: string; parentId: string | null; mimeType: string; bytes: Uint8Array }): Promise<TableItem> {
  const { name, parentId, mimeType, bytes } = fields;
  if (bytes.length > FILE_MAX_BYTES) throw badRequest(`A file can be up to ${FILE_MAX_BYTES / 1024 / 1024} MB`);
  const item = await newItem(drive, userId, { kind: "file", name, parentId }, { mimeType, size: bytes.length, uploadState: "uploading" });
  await writeFile(fileKey(drive.items.idOf(item)), bytes, mimeType);
  return (await updateItem(drive.pk, item.sk, { uploadState: "ready" }))!;
}

/** Marks an uploaded file ready, once S3 has it within the size cap. */
export async function finishUpload(drive: Drive, itemId: string): Promise<TableItem> {
  const item = await driveItem(drive, itemId);
  if (item.kind !== "file") throw badRequest("Only files are uploaded");
  if (item.uploadState === "ready") return item;
  const size = await storedSize(fileKey(itemId));
  if (size === null) throw conflict("The file hasn't arrived yet");
  if (size > FILE_MAX_BYTES) {
    await deleteFiles([fileKey(itemId)]);
    throw badRequest(`A file can be up to ${FILE_MAX_BYTES / 1024 / 1024} MB`);
  }
  return (await updateItem(drive.pk, item.sk, { uploadState: "ready", size }))!;
}

/** A short-lived URL to open a ready file. */
export async function fileDownloadUrl(drive: Drive, itemId: string): Promise<string> {
  const item = await driveItem(drive, itemId);
  if (item.kind !== "file" || item.uploadState !== "ready") throw notFound("File");
  return downloadUrl(fileKey(itemId), item.name as string, SHOWN_INLINE.test(item.mimeType as string));
}

/** Deletes the stored files behind any file items among `items` (from one Drive or a whole partition). */
export async function deleteStoredFiles(items: TableItem[]): Promise<void> {
  // An item's id ends its sort key in every Drive (ids are UUIDs, without "#").
  const keys = items
    .filter((item) => item.type === "DRIVE_ITEM" && item.kind === "file")
    .map((item) => fileKey(item.sk.slice(item.sk.lastIndexOf("#") + 1)));
  if (keys.length > 0) await deleteFiles(keys);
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
  if (item.readOnly === true && (fields.name !== undefined || fields.body !== undefined)) throw conflict("An archived transcript can't be edited");
  if (fields.body !== undefined) {
    if (item.kind !== "note") throw badRequest("Only notes have a body");
    assertValidBody(fields.body);
    updates.body = fields.body;
  }
  return (await updateItem(drive.pk, item.sk, updates))!;
}

/** Deletes an item; a folder takes everything inside it along. */
/** The given items' ids with everything in them, however deep. */
export function withContents(drive: Drive, all: TableItem[], itemIds: Iterable<string>): Set<string> {
  const found = new Set(itemIds);
  // Parents before children isn't guaranteed, so sweep until nothing new joins.
  for (let grew = true; grew; ) {
    grew = false;
    for (const other of all) {
      const id = drive.items.idOf(other);
      if (!found.has(id) && found.has(other.parentId as string)) {
        found.add(id);
        grew = true;
      }
    }
  }
  return found;
}

/** Deletes an item and what's in it; `kept` (items hidden from the deleter) refuses the delete if any are inside. */
export async function deleteDriveItem(drive: Drive, itemId: string, kept: ReadonlySet<string> = new Set()): Promise<void> {
  const item = await driveItem(drive, itemId);
  const all = await driveItems(drive);
  const going = withContents(drive, all, [itemId]);
  if ([...going].some((id) => kept.has(id))) throw conflict("That folder holds a desk's folder you aren't on");
  await deleteStoredFiles(all.filter((other) => going.has(drive.items.idOf(other))));
  await Promise.all([...going].map((id) => deleteItem(item.pk, drive.items.for(id))));
}

/** Deletes a whole Drive, when its space goes. */
export async function deleteDrive(drive: Drive): Promise<void> {
  const items = await driveItems(drive);
  await deleteStoredFiles(items);
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

/**
 * Moves a whole Drive's items into a folder of another Drive, as an Area is
 * archived into Home's Documents: its top-level items go inside the folder,
 * and the rest keep their places. Ids stay the same.
 */
export async function moveDriveIntoFolder(from: Drive, to: Drive, folderId: string): Promise<void> {
  const items = await driveItems(from);
  await Promise.all(
    items.map((item) => putItem({ ...item, pk: to.pk, sk: to.items.for(from.items.idOf(item)), parentId: (item.parentId as string | undefined) ?? folderId })),
  );
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

/** Moves a whole Drive to another partition, as a project is shared or made personal; ids stay the same. */
export async function moveDrive(from: Drive, to: Drive): Promise<void> {
  const items = await driveItems(from);
  await Promise.all(items.map((item) => putItem({ ...item, pk: to.pk, sk: to.items.for(from.items.idOf(item)) })));
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

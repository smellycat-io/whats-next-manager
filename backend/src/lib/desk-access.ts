import { type TableItem, getItem, queryByPk, updateItem, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { driveItems, withContents } from "./drive";
import { type Space, spaceFrom } from "./spaces";
import { workspaceProjectIds } from "./workspace-projects";

/**
 * Who sees which desks (DESKS.md, decided Dec 18 and Dec 21): a Workspace
 * member can be limited to some of its desks (its own and its Projects'),
 * as to some of its Projects. The limit is an allowlist (`deskIds` on their
 * Workspace membership), so a desk added later is hidden until it's added.
 * A desk someone isn't on is hidden from them (its page, chats, reports and
 * its Documents folder) but its tasks aren't. Owners see every desk.
 */

/** The Workspace a space's desks fall under: itself, or a shared Project's Workspace. */
async function workspaceOf(space: Space): Promise<string | null> {
  if (space.ownerId !== null) return null;
  if (space.kind === "workspace") return space.id;
  if (space.kind !== "project") return null;
  return ((await getItem(space.pk, METADATA_SK))?.workspaceId as string | undefined) ?? null;
}

/** Each reader's desk list, or nothing for those who see every desk. */
async function limitsOf(workspaceId: string, readers: readonly string[]): Promise<string[][]> {
  const members = await Promise.all(readers.map((userId) => getItem(workspacePk(workspaceId), sortKeys.member.for(userId))));
  return members.flatMap((member) => (Array.isArray(member?.deskIds) ? [member.deskIds as string[]] : []));
}

/** The space's desks that any of `readers` isn't on: hidden from all of them. */
export async function hiddenDesks(space: Space, readers: readonly string[]): Promise<TableItem[]> {
  const workspaceId = await workspaceOf(space);
  if (!workspaceId) return [];
  const limits = await limitsOf(workspaceId, readers);
  if (limits.length === 0) return [];
  const desks = await queryByPk(space.pk, space.desks.prefix);
  return desks.filter((desk) => limits.some((only) => !only.includes(space.desks.idOf(desk))));
}

/** Whether someone sees a desk. */
export async function seesDesk(space: Space, userId: string, deskId: string): Promise<boolean> {
  return !(await hiddenDesks(space, [userId])).some((desk) => space.desks.idOf(desk) === deskId);
}

/** A desk the person sees; one they aren't on is not found, like a missing one. */
export async function seenDesk(space: Space, userId: string, deskId: string): Promise<TableItem> {
  const desk = await getItem(space.pk, space.desks.for(deskId));
  if (!desk || !(await seesDesk(space, userId, deskId))) throw notFound("Desk");
  return desk;
}

/**
 * The Documents hidden from `readers`: the folders of desks any of them
 * isn't on, with everything in them, and those desks' reports wherever
 * they've been moved.
 */
export async function hiddenDocuments(space: Space, readers: readonly string[], items?: TableItem[]): Promise<Set<string>> {
  const desks = await hiddenDesks(space, readers);
  if (desks.length === 0) return new Set();
  const deskIds = new Set(desks.map((desk) => space.desks.idOf(desk)));
  const all = items ?? (await driveItems(space.drive));
  const folders = desks.flatMap((desk) => (desk.folderId ? [desk.folderId as string] : []));
  const reports = all.filter((item) => deskIds.has(item.deskId as string)).map((item) => space.drive.items.idOf(item));
  return withContents(space.drive, all, [...folders, ...reports]);
}

/** Every desk in a Workspace: its own and its Projects'. */
export async function workspaceDeskIds(workspaceId: string): Promise<string[]> {
  const spaces = [workspaceId, ...(await workspaceProjectIds(workspaceId))].map((id, index) => spaceFrom({ kind: index === 0 ? "workspace" : "project", id, ownerId: null }));
  const desks = await Promise.all(spaces.map(async (space) => (await queryByPk(space.pk, space.desks.prefix)).map((desk) => space.desks.idOf(desk))));
  return desks.flat();
}

/** Refuses a desk list that isn't the Workspace's desks. */
export async function assertWorkspaceDesks(workspaceId: string, deskIds: unknown): Promise<string[]> {
  const inWorkspace = await workspaceDeskIds(workspaceId);
  if (!Array.isArray(deskIds) || deskIds.some((id) => typeof id !== "string" || !inWorkspace.includes(id))) throw badRequest("deskIds must be desks in this Workspace");
  return [...new Set(deskIds as string[])];
}

/** Limits a Workspace member to some of its desks, or with null gives them all again. An owner always has all. */
export async function limitToDesks(workspaceId: string, userId: string, deskIds: string[] | null): Promise<TableItem> {
  const pk = workspacePk(workspaceId);
  const current = await getItem(pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  if (deskIds !== null && current.role === "owner") throw badRequest("A Workspace owner has all its desks");
  const only = deskIds === null ? null : await assertWorkspaceDesks(workspaceId, deskIds);
  return (await updateItem(pk, current.sk, { deskIds: only }))!;
}

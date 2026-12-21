import { Request } from "express";
import { deleteItem, projectPk, putItem, queryByPk, userPk, workspacePk } from "../db/client";
import { METADATA_SK, SETTINGS_SK, SortKey, sortKeys } from "../db/keys";
import { Drive, deleteDrive, moveDrive, personalDrive, sharedDrive } from "./drive";
import { deleteChats, moveChats } from "./chats";
import type { Need, ProjectRole } from "./project-roles";

/**
 * Something with its own Drive and AI manager (AI-MANAGER.md): a life
 * Area, a project (personal or shared), a Workspace, or the person's Home
 * (HOME.md), whose id is their user id.
 */
export type SpaceKind = "area" | "project" | "workspace" | "home";

/** Names a space, for work done outside the request that found it (the manager's replies). */
export interface SpaceRef {
  kind: SpaceKind;
  id: string;
  /** Whose it is, for an Area or personal project; null for a shared Project or Workspace. */
  ownerId: string | null;
}

/** Where a space's record, Drive and chats live. */
export interface Space extends SpaceRef {
  pk: string;
  /** The space's own item: its AREA or PROJECT, a shared space's METADATA, or Home's owner's SETTINGS. */
  recordSk: string;
  drive: Drive;
  chats: SortKey;
  /** Its project tracker's rows (TRACKER.md). */
  tracker: SortKey;
  /** Its budget's lines, its programs' included (BUDGETS.md). */
  budget: SortKey;
  /** Its deadlines, and their links to tasks (DEADLINES.md). */
  deadlines: SortKey;
  deadlineLinks: SortKey;
  /** Its desks (DESKS.md): a Workspace's or project's only. */
  desks: SortKey;
}

export function spaceFrom(ref: SpaceRef): Space {
  if (ref.ownerId) {
    if (ref.kind === "workspace") throw new Error("A Workspace is never personal");
    if (ref.kind === "home" && ref.id !== ref.ownerId) throw new Error("A Home is its owner's");
    // One partition holds the user's every Area and project, so the space is in the key.
    return {
      ...ref,
      pk: userPk(ref.ownerId),
      recordSk: ref.kind === "home" ? SETTINGS_SK : (ref.kind === "area" ? sortKeys.area : sortKeys.project).for(ref.id),
      drive: personalDrive(ref.ownerId, ref.kind, ref.id),
      chats: new SortKey(`CHAT#${ref.kind}:${ref.id}#`),
      tracker: new SortKey(`TRACKER_ROW#${ref.kind}:${ref.id}#`),
      budget: new SortKey(`BUDGET_LINE#${ref.kind}:${ref.id}#`),
      deadlines: new SortKey(`DEADLINE#${ref.kind}:${ref.id}#`),
      deadlineLinks: new SortKey(`DEADLINE_LINK#${ref.kind}:${ref.id}#`),
      desks: new SortKey(`DESK#${ref.kind}:${ref.id}#`),
    };
  }
  if (ref.kind === "home") throw new Error("A Home is always personal");
  const pk = ref.kind === "project" ? projectPk(ref.id) : workspacePk(ref.id);
  return {
    ...ref,
    pk,
    recordSk: METADATA_SK,
    drive: sharedDrive(pk),
    chats: new SortKey("CHAT#"),
    tracker: new SortKey("TRACKER_ROW#"),
    budget: new SortKey("BUDGET_LINE#"),
    deadlines: new SortKey("DEADLINE#"),
    deadlineLinks: new SortKey("DEADLINE_LINK#"),
    desks: new SortKey("DESK#"),
  };
}

/** Just the names, to hand to the reply function. */
export function refOf({ kind, id, ownerId }: SpaceRef): SpaceRef {
  return { kind, id, ownerId };
}

/** The request's space and the caller's role in it; a personal space is its owner's alone, as owner. */
export interface SpaceAccess {
  space: Space;
  role: ProjectRole;
}

/** Finds the request's space, checking the caller's role there meets `need` (PERMISSIONS.md). */
export type SpaceOf = (req: Request, need: Need) => Promise<SpaceAccess>;

/** The items a space keeps under one sort-key prefix, moved and deleted with it as they are. */
const KEYED_CONTENT = ["tracker", "budget", "deadlines", "deadlineLinks", "desks"] as const;

async function deleteKeyed(space: Space, key: SortKey): Promise<void> {
  const items = await queryByPk(space.pk, key.prefix);
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

async function moveKeyed(from: Space, fromKey: SortKey, to: Space, toKey: SortKey): Promise<void> {
  const items = await queryByPk(from.pk, fromKey.prefix);
  await Promise.all(items.map((item) => putItem({ ...item, pk: to.pk, sk: toKey.for(fromKey.idOf(item)) })));
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

/** Deletes a space's tracker rows, once they're archived elsewhere (SPACES.md). */
export async function deleteTracker(space: Space): Promise<void> {
  await deleteKeyed(space, space.tracker);
}

/** Deletes a space's Drive, chats, tracker and budget, when it goes. */
export async function deleteSpaceContent(space: Space): Promise<void> {
  await deleteDrive(space.drive);
  await deleteChats(space);
  for (const content of KEYED_CONTENT) await deleteKeyed(space, space[content]);
}

/** Moves a space's Drive, chats, tracker and budget, as a project is shared or made personal; ids stay the same. */
export async function moveSpaceContent(from: Space, to: Space): Promise<void> {
  await moveDrive(from.drive, to.drive);
  await moveChats(from, to);
  for (const content of KEYED_CONTENT) await moveKeyed(from, from[content], to, to[content]);
}

import { Request } from "express";
import { projectPk, userPk, workspacePk } from "../db/client";
import { METADATA_SK, SortKey, sortKeys } from "../db/keys";
import { Drive, deleteDrive, moveDrive, personalDrive, sharedDrive } from "./drive";
import { deleteChats, moveChats } from "./chats";
import { ProjectRole } from "./project-roles";
import { deleteTracker, moveTracker } from "./tracker";

/**
 * Something with its own Drive and AI manager (AI-MANAGER.md): a life
 * Area, a project (personal or shared) or a Workspace.
 */
export type SpaceKind = "area" | "project" | "workspace";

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
  /** The space's own item: its AREA or PROJECT, or a shared space's METADATA. */
  recordSk: string;
  drive: Drive;
  chats: SortKey;
  /** Its project tracker's rows (TRACKER.md). */
  tracker: SortKey;
}

export function spaceFrom(ref: SpaceRef): Space {
  if (ref.ownerId) {
    if (ref.kind === "workspace") throw new Error("A Workspace is never personal");
    // One partition holds the user's every Area and project, so the space is in the key.
    return {
      ...ref,
      pk: userPk(ref.ownerId),
      recordSk: (ref.kind === "area" ? sortKeys.area : sortKeys.project).for(ref.id),
      drive: personalDrive(ref.ownerId, ref.kind, ref.id),
      chats: new SortKey(`CHAT#${ref.kind}:${ref.id}#`),
      tracker: new SortKey(`TRACKER_ROW#${ref.kind}:${ref.id}#`),
    };
  }
  const pk = ref.kind === "project" ? projectPk(ref.id) : workspacePk(ref.id);
  return { ...ref, pk, recordSk: METADATA_SK, drive: sharedDrive(pk), chats: new SortKey("CHAT#"), tracker: new SortKey("TRACKER_ROW#") };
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

/** Finds the request's space, checking the caller has at least `minimum` there. */
export type SpaceOf = (req: Request, minimum: ProjectRole) => Promise<SpaceAccess>;

/** Deletes a space's Drive, chats and tracker, when it goes. */
export async function deleteSpaceContent(space: Space): Promise<void> {
  await deleteDrive(space.drive);
  await deleteChats(space);
  await deleteTracker(space);
}

/** Moves a space's Drive, chats and tracker, as a project is shared or made personal; ids stay the same. */
export async function moveSpaceContent(from: Space, to: Space): Promise<void> {
  await moveDrive(from.drive, to.drive);
  await moveChats(from, to);
  await moveTracker(from, to);
}

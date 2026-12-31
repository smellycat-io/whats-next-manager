import { projectRole } from "./project-roles";
import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { join } from "./members";
import { ProjectRole, directRole } from "./project-roles";
import { deleteStoredFiles } from "./drive";
import { workspaceScope } from "./scopes";
import { forgetChannelsFor } from "./channels";
import { forgetWorkspaceWaiting } from "./chat-listening";
import { deleteWorkspaceChats } from "./private-chats";
import { filedUnder } from "./areas";

/**
 * A Workspace as the API returns it; `lookup` is the caller's own
 * membership lookup, with their ladder level for it and the Area they
 * filed it under (AREAS.md, Filing).
 */
export function toWorkspace(workspaceId: string, metadata: TableItem, role: ProjectRole, lookup?: TableItem) {
  return {
    id: workspaceId,
    name: metadata.name,
    role,
    priorityLevelId: (lookup?.priorityLevelId as string | undefined) ?? null,
    areaIds: filedUnder(lookup),
    sprintAnchor: (metadata.sprintAnchor as string | undefined) ?? null,
  };
}


/** Creates a Workspace with its creator as owner (COLLABORATION.md). */
export async function createWorkspace(name: string, creatorId: string, creator: Account, workspaceId: string = randomUUID()) {
  const metadata: TableItem = {
    pk: workspacePk(workspaceId),
    sk: METADATA_SK,
    type: "WORKSPACE",
    name,
    createdBy: creatorId,
    createdAt: new Date().toISOString(),
  };
  await putItem(metadata);
  await join(workspaceScope(workspaceId), creatorId, creator, "owner", "direct");
  return toWorkspace(workspaceId, metadata, "owner");
}

/** The Workspaces the user is on, with their role on each. */
export async function listWorkspaces(userId: string) {
  const lookups = await queryByPk(userPk(userId), sortKeys.workspaceMembership.prefix);
  const workspaces = await Promise.all(
    lookups.map(async (lookup) => {
      const scope = workspaceScope(sortKeys.workspaceMembership.idOf(lookup));
      const [metadata, role] = await Promise.all([getItem(scope.pk, METADATA_SK), directRole(scope, userId)]);
      return metadata && role ? toWorkspace(scope.id, metadata, role, lookup) : undefined;
    }),
  );
  return workspaces.filter((workspace) => workspace !== undefined);
}

export async function renameWorkspace(workspaceId: string, name: string, role: ProjectRole) {
  const metadata = await updateItem(workspacePk(workspaceId), METADATA_SK, { name });
  if (!metadata) throw notFound("Workspace");
  return toWorkspace(workspaceId, metadata, role);
}

/** A Workspace's Projects, leaving out any the user has been given no access to (PERMISSIONS.md). */
export async function listWorkspaceProjects(workspaceId: string, userId: string) {
  const listings = await queryByPk(workspacePk(workspaceId), sortKeys.project.prefix);
  const reachable = await Promise.all(listings.map(async (listing) => (await projectRole(sortKeys.project.idOf(listing), userId)) !== undefined));
  return listings
    .filter((_listing, index) => reachable[index])
    .map((listing) => ({ id: sortKeys.project.idOf(listing), name: listing.name as string }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Deletes a Workspace once it has no Projects: its partition and every member's reverse lookup. */
export async function deleteWorkspace(workspaceId: string): Promise<void> {
  const items = await queryByPk(workspacePk(workspaceId));
  if (items.some((item) => item.sk.startsWith(sortKeys.project.prefix))) {
    throw conflict("Delete or move out this Workspace's Projects first");
  }
  await deleteWorkspaceChats(workspaceId);
  const memberIds = items.filter((item) => item.sk.startsWith(sortKeys.member.prefix)).map((item) => sortKeys.member.idOf(item));
  await Promise.all(memberIds.map((userId) => deleteItem(userPk(userId), sortKeys.workspaceMembership.for(workspaceId))));
  await forgetChannelsFor(workspaceId, memberIds);
  await forgetWorkspaceWaiting(workspaceId);
  await deleteStoredFiles(items);
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

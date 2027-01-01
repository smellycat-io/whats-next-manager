import { filedUnder } from "./areas";
import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { join, listMembers } from "./members";
import { ProjectRole, canBeAssigned, projectRole } from "./project-roles";
import { projectScope } from "./scopes";
import { workspaceProjectIds } from "./workspace-projects";
import { deleteStoredFiles } from "./drive";
import { deleteEpicsOfProject } from "./epics";
import { IMPORTANCE_MAX, IMPORTANCE_MIN } from "./tasks";

/** A shared Project's settings (COLLABORATION.md, Project settings). */
export interface SharedProjectSettings {
  showUnassignedToEveryone: boolean;
  unassignedPriorityCutoff: number;
  includeUnassignedDueSoon: boolean;
  backupAssigneeUserId: string | null;
  joinable: boolean;
}

const DEFAULT_SETTINGS: SharedProjectSettings = {
  showUnassignedToEveryone: true,
  unassignedPriorityCutoff: 3,
  includeUnassignedDueSoon: true,
  backupAssigneeUserId: null,
  joinable: false,
};

export const SETTINGS_FIELDS = Object.keys(DEFAULT_SETTINGS) as (keyof SharedProjectSettings)[];

export function settingsOf(metadata: TableItem): SharedProjectSettings {
  return {
    showUnassignedToEveryone: (metadata.showUnassignedToEveryone as boolean | undefined) ?? DEFAULT_SETTINGS.showUnassignedToEveryone,
    unassignedPriorityCutoff: (metadata.unassignedPriorityCutoff as number | undefined) ?? DEFAULT_SETTINGS.unassignedPriorityCutoff,
    includeUnassignedDueSoon: (metadata.includeUnassignedDueSoon as boolean | undefined) ?? DEFAULT_SETTINGS.includeUnassignedDueSoon,
    backupAssigneeUserId: (metadata.backupAssigneeUserId as string | undefined) ?? DEFAULT_SETTINGS.backupAssigneeUserId,
    joinable: (metadata.joinable as boolean | undefined) ?? DEFAULT_SETTINGS.joinable,
  };
}

/**
 * A shared Project as the API returns it: the same shape as a personal
 * project, plus who the caller is on it. `areaIds` are the caller's own
 * private tags, and a shared Project is never a work role.
 */
export function toSharedProject(projectId: string, metadata: TableItem, role: ProjectRole, membership: TableItem | undefined) {
  return {
    id: projectId,
    name: metadata.name,
    areaIds: filedUnder(membership, metadata),
    isWorkRole: false,
    marketRateMin: null,
    marketRateMax: null,
    shared: true,
    role,
    settings: settingsOf(metadata),
    workspaceId: (metadata.workspaceId as string | undefined) ?? null,
    priorityLevelId: (membership?.priorityLevelId as string | undefined) ?? null,
  };
}

/** Where a new shared Project goes: who owns it, under which of their Areas (none in a Workspace), and in which Workspace, if any. */
export interface NewSharedProject {
  name: string;
  ownerId: string;
  owner: Account;
  areaIds: string[];
  workspaceId?: string;
}

/**
 * Starts a shared Project under `projectId`: its METADATA, with the owner
 * as owner and backup person, filed under the owner's own Areas, and
 * listed in its Workspace if it has one. Used to create one and to share
 * an existing personal project.
 */
export async function startSharedProject(projectId: string, { name, ownerId, owner, areaIds, workspaceId }: NewSharedProject) {
  const metadata: TableItem = {
    pk: projectPk(projectId),
    sk: METADATA_SK,
    type: "PROJECT",
    name,
    workspaceId,
    createdBy: ownerId,
    createdAt: new Date().toISOString(),
    backupAssigneeUserId: ownerId,
  };
  await putItem(metadata);
  if (workspaceId) await putItem({ pk: workspacePk(workspaceId), sk: sortKeys.project.for(projectId), type: "WORKSPACE_PROJECT", name });
  await join(projectScope(projectId), ownerId, owner, "owner", "direct");
  const membership = await updateItem(userPk(ownerId), sortKeys.projectMembership.for(projectId), { areaIds: workspaceId ? [] : areaIds });
  return toSharedProject(projectId, metadata, "owner", membership);
}

/** A new shared Project; Home's manager names its id when it proposes one (HOME.md). */
export async function createSharedProject(project: NewSharedProject, projectId: string = randomUUID()) {
  return startSharedProject(projectId, project);
}

/**
 * Puts a shared Project that isn't in a Workspace into one: its people
 * stay on it, and the Workspace's people reach it too (COLLABORATION.md).
 */
export async function moveIntoWorkspace(projectId: string, workspaceId: string, userId: string) {
  const metadata = await getItem(projectPk(projectId), METADATA_SK);
  if (!metadata) throw notFound("Project");
  if (metadata.workspaceId) throw conflict("The Project is already in a Workspace");
  const updated = (await updateItem(projectPk(projectId), METADATA_SK, { workspaceId })) as TableItem;
  await putItem({ pk: workspacePk(workspaceId), sk: sortKeys.project.for(projectId), type: "WORKSPACE_PROJECT", name: metadata.name });
  // It leaves every Area it was filed under (AREAS.md, Filing).
  for (const member of await listMembers(projectScope(projectId))) {
    const lookup = await getItem(userPk(member.userId), sortKeys.projectMembership.for(projectId));
    if (lookup && filedUnder(lookup).length) await updateItem(lookup.pk, lookup.sk, { areaIds: [] });
  }
  return toSharedProject(projectId, updated, "owner", await getItem(userPk(userId), sortKeys.projectMembership.for(projectId)));
}

/** Renames a shared Project's listing in its Workspace, to match the Project. */
export async function renameWorkspaceListing(metadata: TableItem, projectId: string): Promise<void> {
  const workspaceId = metadata.workspaceId as string | undefined;
  if (workspaceId) await updateItem(workspacePk(workspaceId), sortKeys.project.for(projectId), { name: metadata.name });
}

/** One shared Project as one of its people sees it. */
export interface SharedProjectView {
  projectId: string;
  metadata: TableItem;
  role: ProjectRole;
  /** The user's reverse lookup, holding their private Area tags; none for someone reaching it only through its Workspace who hasn't filed it. */
  membership: TableItem | undefined;
}

/** The ids of every shared Project the user reaches: those they're on, and those in their Workspaces. */
async function reachableProjectIds(userId: string): Promise<string[]> {
  const pk = userPk(userId);
  const [projectLookups, workspaceLookups] = await Promise.all([
    queryByPk(pk, sortKeys.projectMembership.prefix),
    queryByPk(pk, sortKeys.workspaceMembership.prefix),
  ]);
  const inWorkspaces = await Promise.all(workspaceLookups.map((lookup) => workspaceProjectIds(sortKeys.workspaceMembership.idOf(lookup))));
  return [...new Set([...projectLookups.map((lookup) => sortKeys.projectMembership.idOf(lookup)), ...inWorkspaces.flat()])];
}

/** Every shared Project the user reaches, directly or through a Workspace, with their role on each. */
export async function sharedProjectsOf(userId: string): Promise<SharedProjectView[]> {
  const views = await Promise.all(
    (await reachableProjectIds(userId)).map(async (projectId) => {
      const [metadata, role, membership] = await Promise.all([
        getItem(projectPk(projectId), METADATA_SK),
        projectRole(projectId, userId),
        getItem(userPk(userId), sortKeys.projectMembership.for(projectId)),
      ]);
      return metadata && role ? { projectId, metadata, role, membership } : undefined;
    }),
  );
  return views.filter((view) => view !== undefined);
}

/** The shared Projects the user is on, as the API returns them. */
export async function listSharedProjects(userId: string) {
  return (await sharedProjectsOf(userId)).map(({ projectId, metadata, role, membership }) => toSharedProject(projectId, metadata, role, membership));
}

/** Validates settings changes: booleans, a 1–10 cutoff, and a backup who can take tasks. */
export async function assertValidSettings(projectId: string, settings: Partial<SharedProjectSettings>): Promise<void> {
  for (const field of ["showUnassignedToEveryone", "includeUnassignedDueSoon", "joinable"] as const) {
    if (settings[field] !== undefined && typeof settings[field] !== "boolean") throw badRequest(`${field} must be true or false`);
  }
  const cutoff = settings.unassignedPriorityCutoff;
  if (cutoff !== undefined && (!Number.isInteger(cutoff) || cutoff < IMPORTANCE_MIN || cutoff > IMPORTANCE_MAX)) {
    throw badRequest(`unassignedPriorityCutoff must be a whole number from ${IMPORTANCE_MIN} to ${IMPORTANCE_MAX}`);
  }
  const backup = settings.backupAssigneeUserId;
  if (backup && !canBeAssigned(await projectRole(projectId, backup))) {
    throw badRequest("backupAssigneeUserId must be an owner or member of the Project");
  }
}

/**
 * Deletes a shared Project: its whole partition, its Workspace listing,
 * and the reverse lookup of everyone who reached it (its Workspace's
 * people may have one holding their private Areas).
 */
export async function deleteSharedProject(projectId: string): Promise<void> {
  const items = await queryByPk(projectPk(projectId));
  const metadata = items.find((item) => item.sk === METADATA_SK);
  const workspaceId = metadata?.workspaceId as string | undefined;
  const people = [
    ...items.filter((item) => item.sk.startsWith(sortKeys.member.prefix)),
    ...(workspaceId ? await queryByPk(workspacePk(workspaceId), sortKeys.member.prefix) : []),
  ].map((item) => sortKeys.member.idOf(item));
  await Promise.all(people.map((userId) => deleteItem(userPk(userId), sortKeys.projectMembership.for(projectId))));
  if (workspaceId) {
    await deleteItem(workspacePk(workspaceId), sortKeys.project.for(projectId));
    await deleteEpicsOfProject(workspaceId, projectId);
  }
  await deleteStoredFiles(items);
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

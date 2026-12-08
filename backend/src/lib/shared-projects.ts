import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import type { Account } from "../auth/account";
import { joinProject } from "./project-members";
import { ProjectRole, canBeAssigned, projectRole } from "./project-roles";
import { IMPORTANCE_MAX, IMPORTANCE_MIN } from "./tasks";

/** A shared Project's settings (COLLABORATION.md, Project settings). */
export interface SharedProjectSettings {
  showUnassignedToEveryone: boolean;
  unassignedPriorityCutoff: number;
  includeUnassignedDueSoon: boolean;
  backupAssigneeUserId: string | null;
}

const DEFAULT_SETTINGS: SharedProjectSettings = {
  showUnassignedToEveryone: true,
  unassignedPriorityCutoff: 3,
  includeUnassignedDueSoon: true,
  backupAssigneeUserId: null,
};

export const SETTINGS_FIELDS = Object.keys(DEFAULT_SETTINGS) as (keyof SharedProjectSettings)[];

export function settingsOf(metadata: TableItem): SharedProjectSettings {
  return {
    showUnassignedToEveryone: (metadata.showUnassignedToEveryone as boolean | undefined) ?? DEFAULT_SETTINGS.showUnassignedToEveryone,
    unassignedPriorityCutoff: (metadata.unassignedPriorityCutoff as number | undefined) ?? DEFAULT_SETTINGS.unassignedPriorityCutoff,
    includeUnassignedDueSoon: (metadata.includeUnassignedDueSoon as boolean | undefined) ?? DEFAULT_SETTINGS.includeUnassignedDueSoon,
    backupAssigneeUserId: (metadata.backupAssigneeUserId as string | undefined) ?? DEFAULT_SETTINGS.backupAssigneeUserId,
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
    areaIds: (membership?.areaIds as string[] | undefined) ?? [],
    isWorkRole: false,
    marketRateMin: null,
    marketRateMax: null,
    shared: true,
    role,
    settings: settingsOf(metadata),
  };
}

/**
 * Starts a shared Project under `projectId`: its METADATA, with `ownerId`
 * as owner and backup person, filed under the owner's own Areas. Used to
 * create one and to share an existing personal project.
 */
export async function startSharedProject(projectId: string, name: string, ownerId: string, owner: Account, areaIds: string[]) {
  const metadata: TableItem = {
    pk: projectPk(projectId),
    sk: METADATA_SK,
    type: "PROJECT",
    name,
    createdBy: ownerId,
    createdAt: new Date().toISOString(),
    backupAssigneeUserId: ownerId,
  };
  await putItem(metadata);
  await joinProject(projectId, ownerId, owner, "owner", "direct");
  const membership = await updateItem(userPk(ownerId), sortKeys.projectMembership.for(projectId), { areaIds });
  return toSharedProject(projectId, metadata, "owner", membership);
}

export async function createSharedProject(name: string, creatorId: string, creator: Account, areaIds: string[]) {
  return startSharedProject(randomUUID(), name, creatorId, creator, areaIds);
}

/** One shared Project as one of its people sees it. */
export interface SharedProjectView {
  projectId: string;
  metadata: TableItem;
  role: ProjectRole;
  /** The user's reverse lookup, holding their private Area tags. */
  membership: TableItem;
}

/** Every shared Project the user is on, with their role on each. */
export async function sharedProjectsOf(userId: string): Promise<SharedProjectView[]> {
  const memberships = await queryByPk(userPk(userId), sortKeys.projectMembership.prefix);
  const views = await Promise.all(
    memberships.map(async (membership) => {
      const projectId = sortKeys.projectMembership.idOf(membership);
      const [metadata, role] = await Promise.all([getItem(projectPk(projectId), METADATA_SK), projectRole(projectId, userId)]);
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
  for (const field of ["showUnassignedToEveryone", "includeUnassignedDueSoon"] as const) {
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

/** Deletes a shared Project: its whole partition and every member's reverse lookup. */
export async function deleteSharedProject(projectId: string): Promise<void> {
  const items = await queryByPk(projectPk(projectId));
  const memberIds = items.filter((item) => item.sk.startsWith(sortKeys.member.prefix)).map((item) => sortKeys.member.idOf(item));
  await Promise.all(memberIds.map((memberId) => deleteItem(userPk(memberId), sortKeys.projectMembership.for(projectId))));
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

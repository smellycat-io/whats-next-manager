import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import type { Account } from "../auth/account";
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

function settingsOf(metadata: TableItem): SharedProjectSettings {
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
 * Creates a shared Project with the creator as its owner and backup
 * person, and files it under their own Areas.
 */
export async function createSharedProject(name: string, creatorId: string, creator: Account, areaIds: string[]) {
  const projectId = randomUUID();
  const pk = projectPk(projectId);
  const now = new Date().toISOString();
  const metadata: TableItem = {
    pk,
    sk: METADATA_SK,
    type: "PROJECT",
    name,
    createdBy: creatorId,
    createdAt: now,
    backupAssigneeUserId: creatorId,
  };
  const membership: TableItem = {
    pk: userPk(creatorId),
    sk: sortKeys.projectMembership.for(projectId),
    type: "PROJECT_MEMBERSHIP",
    areaIds,
  };
  await putItem(metadata);
  await putItem({
    pk,
    sk: sortKeys.member.for(creatorId),
    type: "MEMBER",
    role: "owner",
    email: creator.email,
    displayName: creator.displayName ?? undefined,
    joinedAt: now,
    joinedVia: "direct",
  });
  await putItem(membership);
  return toSharedProject(projectId, metadata, "owner", membership);
}

/** The shared Projects the user is on, as the API returns them. */
export async function listSharedProjects(userId: string) {
  const memberships = await queryByPk(userPk(userId), sortKeys.projectMembership.prefix);
  const projects = await Promise.all(
    memberships.map(async (membership) => {
      const projectId = sortKeys.projectMembership.idOf(membership);
      const [metadata, role] = await Promise.all([
        getItem(projectPk(projectId), METADATA_SK),
        projectRole(projectId, userId),
      ]);
      return metadata && role ? toSharedProject(projectId, metadata, role, membership) : undefined;
    }),
  );
  return projects.filter((project) => project !== undefined);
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

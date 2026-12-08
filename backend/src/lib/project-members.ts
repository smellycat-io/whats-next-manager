import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { ProjectRole } from "./project-roles";

const LAST_OWNER_MESSAGE = "A Project needs at least one owner";

function toMember(item: TableItem) {
  return {
    userId: sortKeys.member.idOf(item),
    role: item.role as ProjectRole,
    email: item.email ?? null,
    displayName: item.displayName ?? null,
    joinedAt: item.joinedAt ?? null,
  };
}

async function memberItems(projectId: string): Promise<TableItem[]> {
  return queryByPk(projectPk(projectId), sortKeys.member.prefix);
}

export async function listMembers(projectId: string) {
  return (await memberItems(projectId)).map(toMember);
}

/** Refuses a change that would leave the Project with no owner. */
async function assertAnotherOwnerRemains(projectId: string, userId: string): Promise<void> {
  const owners = (await memberItems(projectId)).filter((item) => item.role === "owner");
  if (owners.every((owner) => sortKeys.member.idOf(owner) === userId)) throw conflict(LAST_OWNER_MESSAGE);
}

/**
 * Moves the tasks assigned to someone who can no longer take tasks (they
 * left, were removed, or became a viewer) to the backup person, or
 * unassigns them when there's no backup or the backup is that person, in
 * which case the backup setting is cleared too (COLLABORATION.md, Task
 * assignment).
 */
async function handOffAssignments(projectId: string, userId: string): Promise<void> {
  const pk = projectPk(projectId);
  const metadata = await getItem(pk, METADATA_SK);
  let backup = (metadata?.backupAssigneeUserId as string | undefined) ?? null;
  if (backup === userId) {
    await updateItem(pk, METADATA_SK, { backupAssigneeUserId: null });
    backup = null;
  }
  const now = new Date().toISOString();
  const tasks = await queryByPk(pk, sortKeys.task.prefix);
  await Promise.all(
    tasks
      .filter((task) => task.assignedToUserId === userId)
      .map((task) => updateItem(pk, task.sk, { assignedToUserId: backup, updatedAt: now })),
  );
}

/** How someone came to be on a Project (COLLABORATION.md, Joining). */
export type JoinedVia = "direct" | "email" | "link";

/**
 * Puts someone on a Project with `role`, or leaves them as they are if
 * they're already on it: joining never changes an existing role. Returns
 * their role either way.
 */
export async function joinProject(projectId: string, userId: string, account: Account, role: ProjectRole, joinedVia: JoinedVia): Promise<ProjectRole> {
  const pk = projectPk(projectId);
  const existing = await getItem(pk, sortKeys.member.for(userId));
  if (existing) return existing.role as ProjectRole;

  await putItem({
    pk,
    sk: sortKeys.member.for(userId),
    type: "MEMBER",
    role,
    email: account.email,
    displayName: account.displayName ?? undefined,
    joinedAt: new Date().toISOString(),
    joinedVia,
  });
  await putItem({ pk: userPk(userId), sk: sortKeys.projectMembership.for(projectId), type: "PROJECT_MEMBERSHIP" });
  return role;
}

export async function changeRole(projectId: string, userId: string, role: ProjectRole) {
  const pk = projectPk(projectId);
  const current = await getItem(pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  if (current.role === "owner" && role !== "owner") await assertAnotherOwnerRemains(projectId, userId);

  const updated = await updateItem(pk, sortKeys.member.for(userId), { role });
  if (role === "viewer") await handOffAssignments(projectId, userId);
  return toMember(updated as TableItem);
}

/** Takes someone off a Project, whether they leave or an owner removes them. */
export async function removeMember(projectId: string, userId: string): Promise<void> {
  const pk = projectPk(projectId);
  const current = await getItem(pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  if (current.role === "owner") await assertAnotherOwnerRemains(projectId, userId);

  await deleteItem(pk, sortKeys.member.for(userId));
  await deleteItem(userPk(userId), sortKeys.projectMembership.for(projectId));
  await handOffAssignments(projectId, userId);
}

import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { ProjectRole, canBeAssigned, projectRole } from "./project-roles";
import { type Scope, projectScope, workspaceScope } from "./scopes";
import { workspaceProjectIds } from "./workspace-projects";

function toMember(scope: Scope, item: TableItem) {
  return {
    userId: sortKeys.member.idOf(item),
    role: item.role as ProjectRole,
    email: item.email ?? null,
    displayName: item.displayName ?? null,
    joinedAt: item.joinedAt ?? null,
    /** Whether they're on it directly or, for a Project, through its Workspace. */
    via: scope.kind,
  };
}

async function memberItems(scope: Scope): Promise<TableItem[]> {
  return queryByPk(scope.pk, sortKeys.member.prefix);
}

/** The people on a Project or Workspace directly. */
export async function listMembers(scope: Scope) {
  return (await memberItems(scope)).map((item) => toMember(scope, item));
}

/**
 * Everyone who reaches a shared Project: its own members, then its
 * Workspace's members who aren't on it directly, marked `via: "workspace"`.
 * Owners manage the latter on the Workspace.
 */
export async function listProjectPeople(projectId: string) {
  const direct = await listMembers(projectScope(projectId));
  const metadata = await getItem(projectPk(projectId), METADATA_SK);
  const workspaceId = metadata?.workspaceId as string | undefined;
  if (!workspaceId) return direct;
  const onProject = new Set(direct.map((member) => member.userId));
  const throughWorkspace = (await listMembers(workspaceScope(workspaceId))).filter((member) => !onProject.has(member.userId));
  return [...direct, ...throughWorkspace];
}

/** Refuses a change that would leave the Project or Workspace with no owner. */
export async function assertAnotherOwnerRemains(scope: Scope, userId: string): Promise<void> {
  const owners = (await memberItems(scope)).filter((item) => item.role === "owner");
  if (owners.every((owner) => sortKeys.member.idOf(owner) === userId)) throw conflict(`A ${scope.label} needs at least one owner`);
}

/**
 * Moves a Project's tasks assigned to someone who can no longer take
 * tasks there (they left, were removed, or became a viewer, on the Project
 * and its Workspace both) to the backup person, or unassigns them when
 * there's no backup or the backup is that person, in which case the backup
 * setting is cleared too (COLLABORATION.md, Task assignment).
 */
async function handOffIfUnassignable(projectId: string, userId: string): Promise<void> {
  if (canBeAssigned(await projectRole(projectId, userId))) return;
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

/** The Projects a change to someone's place on `scope` can affect: it, or every Project in the Workspace. */
async function affectedProjectIds(scope: Scope): Promise<string[]> {
  return scope.kind === "project" ? [scope.id] : workspaceProjectIds(scope.id);
}

/** How someone came to be on a Project or Workspace (COLLABORATION.md, Joining). */
export type JoinedVia = "direct" | "email" | "link";

/**
 * Puts someone on a Project or Workspace with `role`, or leaves them as
 * they are if they're already on it: joining never changes an existing
 * role. Returns their role either way.
 */
export async function join(scope: Scope, userId: string, account: Account, role: ProjectRole, joinedVia: JoinedVia): Promise<ProjectRole> {
  const existing = await getItem(scope.pk, sortKeys.member.for(userId));
  if (existing) return existing.role as ProjectRole;

  await putItem({
    pk: scope.pk,
    sk: sortKeys.member.for(userId),
    type: "MEMBER",
    role,
    email: account.email,
    displayName: account.displayName ?? undefined,
    joinedAt: new Date().toISOString(),
    joinedVia,
  });
  // Someone who reached a Project through its Workspace may already have
  // a lookup holding their private Areas for it; that stays.
  const lookupSk = scope.membership.for(scope.id);
  if (!(await getItem(userPk(userId), lookupSk))) {
    await putItem({ pk: userPk(userId), sk: lookupSk, type: scope.kind === "project" ? "PROJECT_MEMBERSHIP" : "WORKSPACE_MEMBERSHIP" });
  }
  return role;
}

export async function changeRole(scope: Scope, userId: string, role: ProjectRole) {
  const current = await getItem(scope.pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  if (current.role === "owner" && role !== "owner") await assertAnotherOwnerRemains(scope, userId);

  const updated = await updateItem(scope.pk, sortKeys.member.for(userId), { role });
  if (role === "viewer") await Promise.all((await affectedProjectIds(scope)).map((projectId) => handOffIfUnassignable(projectId, userId)));
  return toMember(scope, updated as TableItem);
}

/** Takes someone off a Project or Workspace, whether they leave or an owner removes them. */
export async function removeMember(scope: Scope, userId: string): Promise<void> {
  const current = await getItem(scope.pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  if (current.role === "owner") await assertAnotherOwnerRemains(scope, userId);

  await deleteItem(scope.pk, sortKeys.member.for(userId));
  if (scope.kind === "workspace") await deleteItem(userPk(userId), scope.membership.for(scope.id));
  await Promise.all(
    (await affectedProjectIds(scope)).map(async (projectId) => {
      // Their private Areas for a Project go once they can't reach it at all.
      if (!(await projectRole(projectId, userId))) await deleteItem(userPk(userId), sortKeys.projectMembership.for(projectId));
      await handOffIfUnassignable(projectId, userId);
    }),
  );
}

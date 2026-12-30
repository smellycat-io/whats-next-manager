import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { toRole } from "life-dashboard-shared-types";
import { NO_ACCESS, type ProjectRole, canBeAssigned, directRole, projectRole, reachesProject } from "./project-roles";
import { type Scope, projectScope, workspaceScope } from "./scopes";
import { workspaceProjectIds } from "./workspace-projects";
import { forgetChannelsFor } from "./channels";
import { leaveWorkspaceChats } from "./private-chats";
import { handOverTaskPeople } from "./task-people";

function toMember(scope: Scope, item: TableItem) {
  return {
    userId: sortKeys.member.idOf(item),
    // "none": a Workspace member given no access to this Project (PERMISSIONS.md).
    role: item.role === NO_ACCESS ? NO_ACCESS : (toRole(item.role) as ProjectRole),
    email: item.email ?? null,
    displayName: item.displayName ?? null,
    joinedAt: item.joinedAt ?? null,
    /** Whether they're on it directly or, for a Project, through its Workspace. */
    via: scope.kind,
    /** On a Workspace, the only Projects it gives them; null for all of them. */
    projectIds: scope.kind === "workspace" ? ((item.projectIds as string[] | undefined) ?? null) : undefined,
    /** On a Workspace, the only desks they see (desk-access.ts); null for all of them. */
    deskIds: scope.kind === "workspace" ? ((item.deskIds as string[] | undefined) ?? null) : undefined,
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
 * Owners and Managers can give the latter a role of their own here (PERMISSIONS.md).
 */
export async function listProjectPeople(projectId: string) {
  const direct = await listMembers(projectScope(projectId));
  const metadata = await getItem(projectPk(projectId), METADATA_SK);
  const workspaceId = metadata?.workspaceId as string | undefined;
  if (!workspaceId) return direct;
  // Workspace members limited to other Projects don't reach this one.
  const inWorkspace = (await memberItems(workspaceScope(workspaceId))).filter((item) => reachesProject(item, projectId)).map((item) => toMember(workspaceScope(workspaceId), item));
  const workspaceRoles = new Map(inWorkspace.map((member) => [member.userId, member.role]));
  const onProject = new Set(direct.map((member) => member.userId));
  // Someone on both has their own role here, in place of the Workspace's (PERMISSIONS.md).
  const withWorkspaceRoles = direct.map((member) => ({ ...member, workspaceRole: (workspaceRoles.get(member.userId) as ProjectRole | undefined) ?? null }));
  return [...withWorkspaceRoles, ...inWorkspace.filter((member) => !onProject.has(member.userId))];
}

/** Refuses a change that would leave the Project or Workspace with no owner. */
export async function assertAnotherOwnerRemains(scope: Scope, userId: string): Promise<void> {
  const owners = (await memberItems(scope)).filter((item) => item.role === "owner");
  if (owners.every((owner) => sortKeys.member.idOf(owner) === userId)) throw conflict(`A ${scope.label} needs at least one owner`);
}

/**
 * Moves a Project's tasks led by someone who can no longer take
 * tasks there (they left, were removed, or became a viewer, on the Project
 * and its Workspace both) to the backup person, or leaves them with no Lead when
 * there's no backup or the backup is that person, in which case the backup
 * setting is cleared too (COLLABORATION.md, Task people).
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
  // Someone who left drops off Involved too; a viewer stays, since anyone with access can be Involved.
  const left = (await projectRole(projectId, userId)) === undefined;
  await handOverTaskPeople(projectId, userId, { lead: backup, involved: left ? null : userId });
}

/** The Projects a change to someone's place on `scope` can affect: it, or every Project in the Workspace. */
async function affectedProjectIds(scope: Scope): Promise<string[]> {
  return scope.kind === "project" ? [scope.id] : workspaceProjectIds(scope.id);
}

/** How someone came to be on a Project or Workspace (COLLABORATION.md, Joining). */
/** "override": a Workspace member given their own role on one of its Projects (PERMISSIONS.md). */
export type JoinedVia = "direct" | "email" | "link" | "override";

/**
 * Puts someone on a Project or Workspace with `role`, or leaves them as
 * they are if they're already on it: joining never changes an existing
 * role, nor sets a Project role for someone its Workspace already gives
 * one. Returns their role either way.
 */
export async function join(scope: Scope, userId: string, account: Account, role: ProjectRole, joinedVia: JoinedVia): Promise<ProjectRole> {
  const existing = await getItem(scope.pk, sortKeys.member.for(userId));
  if (existing) return toRole(existing.role) ?? role;
  // An invite to a Project never lowers what its Workspace gives them; making one does put its maker on it.
  const throughWorkspace = scope.kind === "project" && joinedVia !== "direct" ? await projectRole(scope.id, userId) : undefined;
  if (throughWorkspace) return throughWorkspace;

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

/**
 * Changes someone's role. On a Project in a Workspace, a Workspace member
 * not on the Project gets a role of their own there, higher or lower than
 * their Workspace role, or "none" (PERMISSIONS.md).
 */
export async function changeRole(scope: Scope, userId: string, role: ProjectRole | typeof NO_ACCESS) {
  const current = (await getItem(scope.pk, sortKeys.member.for(userId))) ?? (await workspaceMemberToOverride(scope, userId));
  if (!current) throw notFound("Member");
  if (role === NO_ACCESS && current.joinedVia !== "override") throw badRequest("Only a Workspace member can be given no access to one of its Projects");
  if (current.role === "owner" && role !== "owner") await assertAnotherOwnerRemains(scope, userId);

  // An owner has all of a Workspace's Projects and desks.
  const updated = { ...current, role, ...(scope.kind === "workspace" && role === "owner" ? { projectIds: undefined, deskIds: undefined } : {}) };
  await putItem(updated);
  if (!canBeAssigned(toRole(role))) await Promise.all((await affectedProjectIds(scope)).map((projectId) => handOffIfUnassignable(projectId, userId)));
  return toMember(scope, updated);
}

/**
 * Limits a Workspace member to some of its Projects, or with null gives
 * them all again. They lose the others at once: their tasks there are
 * handed off and their private filing of them goes. Someone given their
 * own role on a Project keeps it either way. An owner always has all.
 */
export async function limitToProjects(workspaceId: string, userId: string, projectIds: string[] | null) {
  const scope = workspaceScope(workspaceId);
  const current = await getItem(scope.pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  const inWorkspace = await workspaceProjectIds(workspaceId);
  if (projectIds !== null) {
    if (!Array.isArray(projectIds) || projectIds.some((id) => typeof id !== "string" || !inWorkspace.includes(id))) throw badRequest("projectIds must be Projects in this Workspace");
    if (current.role === "owner") throw badRequest("A Workspace owner has all its Projects");
  }
  const updated = (await updateItem(scope.pk, current.sk, { projectIds: projectIds === null ? null : [...new Set(projectIds)] }))!;
  await Promise.all(
    inWorkspace.map(async (projectId) => {
      if (await projectRole(projectId, userId)) return;
      await deleteItem(userPk(userId), sortKeys.projectMembership.for(projectId));
      await handOffIfUnassignable(projectId, userId);
    }),
  );
  return toMember(scope, updated);
}

/** A new Project member record for someone who reaches the Project through its Workspace. */
async function workspaceMemberToOverride(scope: Scope, userId: string): Promise<TableItem | undefined> {
  if (scope.kind !== "project") return undefined;
  const workspaceId = (await getItem(scope.pk, METADATA_SK))?.workspaceId as string | undefined;
  if (!workspaceId || !(await directRole(workspaceScope(workspaceId), userId))) return undefined;
  const fromWorkspace = await getItem(workspaceScope(workspaceId).pk, sortKeys.member.for(userId));
  return {
    pk: scope.pk,
    sk: sortKeys.member.for(userId),
    type: "MEMBER",
    email: fromWorkspace?.email,
    displayName: fromWorkspace?.displayName,
    joinedAt: new Date().toISOString(),
    joinedVia: "override",
  };
}

/** Takes someone off a Project or Workspace, whether they leave or an owner removes them. */
export async function removeMember(scope: Scope, userId: string): Promise<void> {
  const current = await getItem(scope.pk, sortKeys.member.for(userId));
  if (!current) throw notFound("Member");
  if (current.role === "owner") await assertAnotherOwnerRemains(scope, userId);

  await deleteItem(scope.pk, sortKeys.member.for(userId));
  if (scope.kind === "workspace") {
    await deleteItem(userPk(userId), scope.membership.for(scope.id));
    await leaveWorkspaceChats(scope.id, userId);
    await forgetChannelsFor(scope.id, [userId]);
  }
  await Promise.all(
    (await affectedProjectIds(scope)).map(async (projectId) => {
      // Their private Areas for a Project go once they can't reach it at all.
      if (!(await projectRole(projectId, userId))) await deleteItem(userPk(userId), sortKeys.projectMembership.for(projectId));
      await handOffIfUnassignable(projectId, userId);
    }),
  );
}

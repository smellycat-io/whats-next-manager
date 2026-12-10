import { getItem, projectPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { type Scope, workspaceScope } from "./scopes";

/** Roles on a shared Project or Workspace, lowest first (see COLLABORATION.md). */
export const PROJECT_ROLES = ["viewer", "member", "owner"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/** Whether `role` grants at least what `minimum` does. */
export function hasRole(role: ProjectRole, minimum: ProjectRole): boolean {
  return PROJECT_ROLES.indexOf(role) >= PROJECT_ROLES.indexOf(minimum);
}

/** The higher of two roles, either of which may be missing. */
export function higherRole(a: ProjectRole | undefined, b: ProjectRole | undefined): ProjectRole | undefined {
  if (!a || !b) return a ?? b;
  return hasRole(a, b) ? a : b;
}

/** Owners and members can take tasks; viewers can't. */
export function canBeAssigned(role: ProjectRole | undefined): boolean {
  return role !== undefined && hasRole(role, "member");
}

/** The user's own role recorded on a Project or Workspace, or undefined when they aren't on it directly. */
export async function directRole(scope: Scope, userId: string): Promise<ProjectRole | undefined> {
  const member = await getItem(scope.pk, sortKeys.member.for(userId));
  return member?.role as ProjectRole | undefined;
}

/**
 * The user's role on a shared Project: the higher of their role on it and
 * their role on its Workspace, if it's in one (COLLABORATION.md, Roles).
 * Undefined when they reach it neither way.
 */
export async function projectRole(projectId: string, userId: string): Promise<ProjectRole | undefined> {
  const pk = projectPk(projectId);
  const [member, metadata] = await Promise.all([getItem(pk, sortKeys.member.for(userId)), getItem(pk, METADATA_SK)]);
  const workspaceId = metadata?.workspaceId as string | undefined;
  const throughWorkspace = workspaceId ? await directRole(workspaceScope(workspaceId), userId) : undefined;
  return higherRole(member?.role as ProjectRole | undefined, throughWorkspace);
}

/** The user's role on a Project (counting its Workspace) or on a Workspace. */
export async function roleIn(scope: Scope, userId: string): Promise<ProjectRole | undefined> {
  return scope.kind === "project" ? projectRole(scope.id, userId) : directRole(scope, userId);
}

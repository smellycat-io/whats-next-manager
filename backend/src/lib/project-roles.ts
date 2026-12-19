import { type ProjectRole, type Section, can, toRole } from "life-dashboard-shared-types";
import { type TableItem, getItem, projectPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { forbidden, notFound } from "../http/errors";
import { type Scope, workspaceScope } from "./scopes";

export { type ProjectRole, can } from "life-dashboard-shared-types";

/** Stored on a Project for a Workspace member who gets nothing there (PERMISSIONS.md). */
export const NO_ACCESS = "none";

/** Whether someone with this role can take tasks: they can work on them. */
export function canBeAssigned(role: ProjectRole | undefined): boolean {
  return can(role, "tasks", "edit");
}

/** The user's own role recorded on a Project or Workspace; undefined when they aren't on it directly or have no access. */
export async function directRole(scope: Scope, userId: string): Promise<ProjectRole | undefined> {
  return toRole((await getItem(scope.pk, sortKeys.member.for(userId)))?.role);
}

/**
 * The user's role on a shared Project (PERMISSIONS.md): their role on the
 * Project when it sets one, higher or lower, or "none"; otherwise their
 * role on its Workspace, if it's in one and the Workspace gives them this
 * Project (they may be limited to some of its Projects). Undefined when
 * they reach it neither way.
 */
export async function projectRole(projectId: string, userId: string): Promise<ProjectRole | undefined> {
  const pk = projectPk(projectId);
  const [member, metadata] = await Promise.all([getItem(pk, sortKeys.member.for(userId)), getItem(pk, METADATA_SK)]);
  if (member) return toRole(member.role);
  const workspaceId = metadata?.workspaceId as string | undefined;
  if (!workspaceId) return undefined;
  const inWorkspace = await getItem(workspaceScope(workspaceId).pk, sortKeys.member.for(userId));
  return inWorkspace && reachesProject(inWorkspace, projectId) ? toRole(inWorkspace.role) : undefined;
}

/**
 * Whether a Workspace member's Workspace role carries to one of its
 * Projects: always, unless they're limited to some Projects (`projectIds`
 * on their Workspace membership) and this isn't one of them. A Project
 * added later isn't theirs until it's added to their list.
 */
export function reachesProject(workspaceMember: TableItem, projectId: string): boolean {
  const only = workspaceMember.projectIds as string[] | undefined;
  return !only || only.includes(projectId);
}

/** The user's role on a Project (counting its Workspace) or on a Workspace. */
export async function roleIn(scope: Scope, userId: string): Promise<ProjectRole | undefined> {
  return scope.kind === "project" ? projectRole(scope.id, userId) : directRole(scope, userId);
}

/** What a request needs on a space, like "tasks:edit" or "budget:view" (PERMISSIONS.md). */
export type Need = `${Section}:${"view" | "edit"}`;

export function meets(role: ProjectRole | undefined, need: Need): boolean {
  const [section, level] = need.split(":") as [Section, "view" | "edit"];
  return can(role, section, level);
}

/**
 * Refuses a role that doesn't meet `need`: 403 when they can see that
 * section but not change it, 404 when they can't see it at all, so its
 * contents aren't revealed.
 */
export function assertMeets(role: ProjectRole, need: Need): void {
  if (meets(role, need)) return;
  const [section] = need.split(":");
  throw meets(role, `${section}:view` as Need) ? forbidden() : notFound(section);
}

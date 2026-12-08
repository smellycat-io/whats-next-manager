import { getItem, projectPk } from "../db/client";
import { sortKeys } from "../db/keys";

/** Roles on a shared Project, lowest first (see COLLABORATION.md). */
export const PROJECT_ROLES = ["viewer", "member", "owner"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/** Whether `role` grants at least what `minimum` does. */
export function hasRole(role: ProjectRole, minimum: ProjectRole): boolean {
  return PROJECT_ROLES.indexOf(role) >= PROJECT_ROLES.indexOf(minimum);
}

/** Owners and members can take tasks; viewers can't. */
export function canBeAssigned(role: ProjectRole | undefined): boolean {
  return role !== undefined && hasRole(role, "member");
}

/**
 * The user's role on a shared Project, or undefined when they aren't on
 * it. Workspace roles join this once Workspaces exist.
 */
export async function projectRole(projectId: string, userId: string): Promise<ProjectRole | undefined> {
  const member = await getItem(projectPk(projectId), sortKeys.member.for(userId));
  return member?.role as ProjectRole | undefined;
}

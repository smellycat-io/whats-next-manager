import { Request } from "express";
import { notFound } from "../http/errors";
import { isDelegated } from "./delegation";
import { type Need, type ProjectRole, assertMeets, roleIn } from "../lib/project-roles";
import { type Scope, projectScope } from "../lib/scopes";

/**
 * The one access check for shared Projects and Workspaces
 * (COLLABORATION.md, Access control; PERMISSIONS.md). Returns the caller's
 * role when it meets `need`.
 *
 * - Not on it → 404, so its existence isn't revealed.
 * - On it, but their role can't see that section → 404; can see it but
 *   not change it → 403.
 * - An agent acting for a user (delegated access) → 404: delegation
 *   reaches only the owner's personal data (AGENT-WORKERS.md).
 */
export async function requireRole(req: Request, scope: Scope, need: Need): Promise<ProjectRole> {
  if (isDelegated(req)) throw notFound(scope.label);
  const role = await roleIn(scope, req.userId);
  if (!role) throw notFound(scope.label);
  assertMeets(role, need);
  return role;
}

export function requireProjectRole(req: Request, projectId: string, need: Need): Promise<ProjectRole> {
  return requireRole(req, projectScope(projectId), need);
}

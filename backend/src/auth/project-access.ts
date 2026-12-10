import { Request } from "express";
import { forbidden, notFound } from "../http/errors";
import { isDelegated } from "./delegation";
import { ProjectRole, hasRole, roleIn } from "../lib/project-roles";
import { type Scope, projectScope } from "../lib/scopes";

/**
 * The one access check for shared Projects and Workspaces
 * (COLLABORATION.md, Access control). Returns the caller's role when it's
 * at least `minimum`.
 *
 * - Not on it → 404, so its existence isn't revealed.
 * - On it with too low a role → 403.
 * - An agent acting for a user (delegated access) → 404: delegation
 *   reaches only the owner's personal data (AGENT-WORKERS.md).
 */
export async function requireRole(req: Request, scope: Scope, minimum: ProjectRole): Promise<ProjectRole> {
  if (isDelegated(req)) throw notFound(scope.label);
  const role = await roleIn(scope, req.userId);
  if (!role) throw notFound(scope.label);
  if (!hasRole(role, minimum)) throw forbidden();
  return role;
}

export function requireProjectRole(req: Request, projectId: string, minimum: ProjectRole): Promise<ProjectRole> {
  return requireRole(req, projectScope(projectId), minimum);
}

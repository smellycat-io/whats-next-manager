import { Request } from "express";
import { forbidden, notFound } from "../http/errors";
import { isDelegated } from "./delegation";
import { ProjectRole, hasRole, projectRole } from "../lib/project-roles";

/**
 * The one access check for shared Projects (COLLABORATION.md, Access
 * control). Returns the caller's role when it's at least `minimum`.
 *
 * - Not on the Project → 404, so its existence isn't revealed.
 * - On it with too low a role → 403.
 * - An agent acting for a user (delegated access) → 404: delegation
 *   reaches only the owner's personal data (AGENT-WORKERS.md).
 */
export async function requireProjectRole(req: Request, projectId: string, minimum: ProjectRole): Promise<ProjectRole> {
  if (isDelegated(req)) throw notFound("Project");
  const role = await projectRole(projectId, req.userId);
  if (!role) throw notFound("Project");
  if (!hasRole(role, minimum)) throw forbidden();
  return role;
}

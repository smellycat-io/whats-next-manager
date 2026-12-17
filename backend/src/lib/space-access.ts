import { getItem, projectPk, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { forbidden, notFound } from "../http/errors";
import { type ProjectRole, hasRole, roleIn } from "./project-roles";
import { projectScope, workspaceScope } from "./scopes";
import { type SpaceAccess, type SpaceKind, spaceFrom } from "./spaces";

/**
 * Finds a space for a user with at least `minimum` there: their own Home,
 * Area or project (as owner), or a shared Project or Workspace they're on.
 * `shared: false` leaves shared ones out, for agents acting for someone.
 */
export async function spaceAccess(userId: string, kind: SpaceKind, id: string, minimum: ProjectRole, { shared = true } = {}): Promise<SpaceAccess> {
  if (kind === "home") {
    if (id !== userId) throw notFound("Home");
    return { space: spaceFrom({ kind, id, ownerId: userId }), role: "owner" };
  }
  if (kind === "area") {
    if (!(await getItem(userPk(userId), sortKeys.area.for(id)))) throw notFound("Area");
    return { space: spaceFrom({ kind, id, ownerId: userId }), role: "owner" };
  }
  if (kind === "project" && !(shared && (await getItem(projectPk(id), METADATA_SK)))) {
    if (!(await getItem(userPk(userId), sortKeys.project.for(id)))) throw notFound("Project");
    return { space: spaceFrom({ kind, id, ownerId: userId }), role: "owner" };
  }
  const scope = kind === "project" ? projectScope(id) : workspaceScope(id);
  const role = shared ? await roleIn(scope, userId) : undefined;
  if (!role) throw notFound(scope.label);
  if (!hasRole(role, minimum)) throw forbidden();
  return { space: spaceFrom({ kind, id, ownerId: null }), role };
}

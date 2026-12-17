import { getItem, projectPk, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { notFound } from "../http/errors";
import { type Need, type ProjectRole, assertMeets, roleIn } from "./project-roles";
import { projectScope, workspaceScope } from "./scopes";
import { type Space, type SpaceAccess, type SpaceKind, spaceFrom } from "./spaces";

/**
 * Finds a space for a user whose role there meets `need` (PERMISSIONS.md):
 * their own Home, Area or project (as owner), or a shared Project or
 * Workspace they're on.
 * `shared: false` leaves shared ones out, for agents acting for someone.
 */
export async function spaceAccess(userId: string, kind: SpaceKind, id: string, need: Need, { shared = true } = {}): Promise<SpaceAccess> {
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
  // A section they can't even see answers as if it weren't there.
  assertMeets(role, need);
  return { space: spaceFrom({ kind, id, ownerId: null }), role };
}

/** Someone's role in a space they're already in: owner of their own, or their role on a shared one. */
export async function roleInSpace(space: Space, userId: string): Promise<ProjectRole | undefined> {
  if (space.ownerId) return space.ownerId === userId ? "owner" : undefined;
  return roleIn(space.kind === "project" ? projectScope(space.id) : workspaceScope(space.id), userId);
}

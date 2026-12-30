import { Request, Router } from "express";
import { requireRole } from "../auth/project-access";
import { badRequest, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { audit } from "../lib/audit";
import { limitToDesks } from "../lib/desk-access";
import { getItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { callerAccount } from "../auth/account";
import { inviteByEmail, listEmailInvites, withdrawEmailInvite } from "../lib/email-invites";
import { invitedProjectPeople } from "../lib/task-people";
import { changeRole, limitToProjects, listMembers, listProjectPeople, removeMember } from "../lib/members";
import { NO_ACCESS, type ProjectRole } from "../lib/project-roles";
import { forbidden } from "../http/errors";
import { toRole } from "life-dashboard-shared-types";
import type { Scope } from "../lib/scopes";

/**
 * The people on a shared Project or a Workspace — see COLLABORATION.md.
 * Mounted at /projects/:id/members and /workspaces/:id/members, inside
 * routers that already authenticate the caller. `scopeOf` reads which
 * one from the merged route params. Owners and Managers manage people;
 * Managers never make, change or remove owners (PERMISSIONS.md).
 */
export function membersRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  // On a Project, this also lists its Workspace's people, who can be assigned its tasks.
  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "settings:view");
    // Asked for, a Project's list adds those invited who haven't joined, so tasks can be theirs already (COLLABORATION.md, Task people).
    const invited = scope.kind === "project" && req.query.withInvited === "1" ? await invitedProjectPeople(scope.id) : [];
    res.json(scope.kind === "project" ? [...(await listProjectPeople(scope.id)), ...invited] : await listMembers(scope));
  });

  // Invites by email: owners and Managers see, send and withdraw them (COLLABORATION.md, Joining).
  router.get("/invites", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "people:edit");
    res.json(await listEmailInvites(scope));
  });

  router.post("/invites", async (req, res) => {
    const scope = scopeOf(req);
    const callerRole = await requireRole(req, scope, "people:edit");
    const role = roleFrom(req.body);
    if (role === "owner" && callerRole !== "owner") throw forbidden();
    const { email, projectIds = null, deskIds = null } = bodyOf<{ email: string; projectIds: string[] | null; deskIds: string[] | null }>(req.body);
    const invite = await inviteByEmail(scope, email, role, req.userId, await callerAccount(req), projectIds, deskIds);
    audit("people.invited", { by: req.userId, scope: `${scope.kind}:${scope.id}`, role });
    res.status(201).json(invite);
  });

  router.delete("/invites/:email", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "people:edit");
    if (!(await withdrawEmailInvite(scope, req.params.email))) throw notFound("Invite");
    res.status(204).send();
  });

  // { role }: a new role. On a Project, also sets a Workspace member's
  // role there, higher or lower, or "none" for no access (PERMISSIONS.md).
  router.put("/:userId", async (req, res) => {
    const scope = scopeOf(req);
    const callerRole = await requireRole(req, scope, "people:edit");
    const { role: raw } = bodyOf<{ role?: unknown }>(req.body);
    const role = scope.kind === "project" && raw === NO_ACCESS ? NO_ACCESS : roleFrom(req.body);
    if (callerRole !== "owner" && (role === "owner" || (await isOwner(scope, req.params.userId)))) throw forbidden();
    const changed = await changeRole(scope, req.params.userId, role);
    audit("people.role_changed", { by: req.userId, scope: `${scope.kind}:${scope.id}`, userId: req.params.userId, role });
    res.json(changed);
  });

  // { projectIds }: on a Workspace, the only Projects it gives them, or null for all.
  router.put("/:userId/projects", async (req, res) => {
    const scope = scopeOf(req);
    const callerRole = await requireRole(req, scope, "people:edit");
    if (scope.kind !== "workspace") throw badRequest("Only a Workspace's people can be limited to some of its Projects");
    if (callerRole !== "owner" && (await isOwner(scope, req.params.userId))) throw forbidden();
    const { projectIds = null } = bodyOf<{ projectIds: string[] | null }>(req.body);
    const changed = await limitToProjects(scope.id, req.params.userId, projectIds);
    audit("people.projects_changed", { by: req.userId, scope: `${scope.kind}:${scope.id}`, userId: req.params.userId, projectIds });
    res.json(changed);
  });

  // { deskIds }: on a Workspace, the only desks they see (its own and its Projects'), or null for all.
  router.put("/:userId/desks", async (req, res) => {
    const scope = scopeOf(req);
    const callerRole = await requireRole(req, scope, "people:edit");
    if (scope.kind !== "workspace") throw badRequest("Only a Workspace's people can be limited to some of its desks");
    if (callerRole !== "owner" && (await isOwner(scope, req.params.userId))) throw forbidden();
    const { deskIds = null } = bodyOf<{ deskIds: string[] | null }>(req.body);
    await limitToDesks(scope.id, req.params.userId, deskIds);
    audit("people.desks_changed", { by: req.userId, scope: `${scope.kind}:${scope.id}`, userId: req.params.userId, deskIds });
    res.json((await listMembers(scope)).find((member) => member.userId === req.params.userId));
  });

  // An owner or Manager removes someone, or anyone leaves on their own.
  // On a Project, removing a Workspace member's own role there puts them
  // back on their Workspace role.
  router.delete("/:userId", async (req, res) => {
    const scope = scopeOf(req);
    const leaving = req.params.userId === req.userId;
    const callerRole = await requireRole(req, scope, leaving ? "settings:view" : "people:edit");
    if (!leaving && callerRole !== "owner" && (await isOwner(scope, req.params.userId))) throw forbidden();
    await removeMember(scope, req.params.userId);
    audit("people.removed", { by: req.userId, scope: `${scope.kind}:${scope.id}`, userId: req.params.userId });
    res.status(204).send();
  });

  return router;
}

/** The role a request names; "member", the old name for Staff, still counts. */
function roleFrom(body: unknown): ProjectRole {
  const { role } = bodyOf<{ role?: unknown }>(body);
  if (!role) throw badRequest("role is required");
  const known = toRole(role);
  if (!known) throw badRequest("role must be owner, manager, staff, finance, partner or viewer");
  return known;
}

async function isOwner(scope: Scope, userId: string): Promise<boolean> {
  return (await getItem(scope.pk, sortKeys.member.for(userId)))?.role === "owner";
}

import { Request, Router } from "express";
import { requireRole } from "../auth/project-access";
import { badRequest, notFound } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { callerAccount } from "../auth/account";
import { inviteByEmail, listEmailInvites, withdrawEmailInvite } from "../lib/email-invites";
import { changeRole, listMembers, listProjectPeople, removeMember } from "../lib/members";
import { PROJECT_ROLES, ProjectRole } from "../lib/project-roles";
import type { Scope } from "../lib/scopes";

/**
 * The people on a shared Project or a Workspace — see COLLABORATION.md.
 * Mounted at /projects/:id/members and /workspaces/:id/members, inside
 * routers that already authenticate the caller. `scopeOf` reads which
 * one from the merged route params.
 */
export function membersRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  // On a Project, this also lists its Workspace's people, who can be assigned its tasks.
  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "viewer");
    res.json(scope.kind === "project" ? await listProjectPeople(scope.id) : await listMembers(scope));
  });

  // Invites by email: owners see, send and withdraw them (COLLABORATION.md, Joining).
  router.get("/invites", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "owner");
    res.json(await listEmailInvites(scope));
  });

  router.post("/invites", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "owner");
    const { email, role } = bodyOf<{ email: string; role: ProjectRole }>(req.body);
    if (!role) throw badRequest("role is required");
    assertOneOf(role, PROJECT_ROLES, "role");
    res.status(201).json(await inviteByEmail(scope, email, role, req.userId, await callerAccount(req)));
  });

  router.delete("/invites/:email", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "owner");
    if (!(await withdrawEmailInvite(scope, req.params.email))) throw notFound("Invite");
    res.status(204).send();
  });

  router.put("/:userId", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "owner");
    const { role } = bodyOf<{ role: ProjectRole }>(req.body);
    if (!role) throw badRequest("role is required");
    assertOneOf(role, PROJECT_ROLES, "role");
    res.json(await changeRole(scope, req.params.userId, role));
  });

  // An owner removes someone, or anyone leaves on their own.
  router.delete("/:userId", async (req, res) => {
    const scope = scopeOf(req);
    const leaving = req.params.userId === req.userId;
    await requireRole(req, scope, leaving ? "viewer" : "owner");
    await removeMember(scope, req.params.userId);
    res.status(204).send();
  });

  return router;
}

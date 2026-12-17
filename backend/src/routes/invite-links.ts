import { Request, Router } from "express";
import { requireRole } from "../auth/project-access";
import { badRequest, notFound } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { INVITE_LINK_ROLES, InviteLinkRole, assertValidExpiry, createInviteLink, listInviteLinks, revokeInviteLink } from "../lib/invite-links";
import type { Scope } from "../lib/scopes";

/**
 * A shared Project's or Workspace's invite links, managed by its owners and Managers —
 * see COLLABORATION.md, Joining. Mounted at /projects/:id/invite-links and
 * /workspaces/:id/invite-links, inside routers that already authenticate
 * the caller.
 */
export function inviteLinksRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "people:edit");
    res.json(await listInviteLinks(scope));
  });

  router.post("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "people:edit");
    const { role: raw, expiresAt } = bodyOf<{ role: unknown; expiresAt: string | null }>(req.body);
    if (!raw) throw badRequest("role is required");
    // "member" is the old name for Staff.
    const role = (raw === "member" ? "staff" : raw) as InviteLinkRole;
    assertOneOf(role, INVITE_LINK_ROLES, "role");
    assertValidExpiry(expiresAt);
    res.status(201).json(await createInviteLink(scope, role, expiresAt ?? null, req.userId));
  });

  router.delete("/:linkId", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "people:edit");
    if (!(await revokeInviteLink(scope, req.params.linkId))) throw notFound("Invite link");
    res.status(204).send();
  });

  return router;
}

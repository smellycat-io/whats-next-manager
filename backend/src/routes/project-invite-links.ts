import { Request, Router } from "express";
import { requireProjectRole } from "../auth/project-access";
import { badRequest, notFound } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { INVITE_LINK_ROLES, InviteLinkRole, assertValidExpiry, createInviteLink, listInviteLinks, revokeInviteLink } from "../lib/invite-links";

/**
 * A shared Project's invite links, managed by its owners — see
 * COLLABORATION.md, Joining. Mounted at /projects/:projectId/invite-links
 * inside projectsRouter, so the caller is already authenticated.
 */
export const projectInviteLinksRouter = Router({ mergeParams: true });

// The :projectId from the parent route, which merged params don't type.
const projectIdOf = (req: Request) => (req.params as { projectId: string }).projectId;

projectInviteLinksRouter.get("/", async (req, res) => {
  await requireProjectRole(req, projectIdOf(req), "owner");
  res.json(await listInviteLinks(projectIdOf(req)));
});

projectInviteLinksRouter.post("/", async (req, res) => {
  await requireProjectRole(req, projectIdOf(req), "owner");
  const { role, expiresAt } = bodyOf<{ role: InviteLinkRole; expiresAt: string | null }>(req.body);
  if (!role) throw badRequest("role is required");
  assertOneOf(role, INVITE_LINK_ROLES, "role");
  assertValidExpiry(expiresAt);
  res.status(201).json(await createInviteLink(projectIdOf(req), role, expiresAt ?? null, req.userId));
});

projectInviteLinksRouter.delete("/:linkId", async (req, res) => {
  await requireProjectRole(req, projectIdOf(req), "owner");
  if (!(await revokeInviteLink(projectIdOf(req), req.params.linkId))) throw notFound("Invite link");
  res.status(204).send();
});

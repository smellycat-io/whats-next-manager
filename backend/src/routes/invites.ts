import { Router } from "express";
import { callerAccount } from "../auth/account";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { getItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { usableInviteLink } from "../lib/invite-links";
import { joinProject } from "../lib/project-members";
import { projectRole } from "../lib/project-roles";
import { toSharedProject } from "../lib/shared-projects";

/**
 * Joining a shared Project through an invite — see COLLABORATION.md,
 * Joining. Tokens travel in the body rather than the path, so they stay
 * out of access logs. Only people join Projects, never an agent acting
 * for one.
 */
export const invitesRouter = Router();
invitesRouter.use(requireUserId, (req, _res, next) => {
  if (isDelegated(req)) throw forbidden();
  next();
});

interface TokenBody {
  token: string;
}

// What a link would join, so the app can show it before accepting.
invitesRouter.post("/preview", async (req, res) => {
  const link = await usableInviteLink(bodyOf<TokenBody>(req.body).token);
  res.json({
    projectName: link.project.name,
    role: link.role,
    currentRole: (await projectRole(link.projectId, req.userId)) ?? null,
  });
});

invitesRouter.post("/accept", async (req, res) => {
  const link = await usableInviteLink(bodyOf<TokenBody>(req.body).token);
  const role = await joinProject(link.projectId, req.userId, await callerAccount(req), link.role, "link");

  const membership = await getItem(userPk(req.userId), sortKeys.projectMembership.for(link.projectId));
  res.json(toSharedProject(link.projectId, link.project, role, membership));
});

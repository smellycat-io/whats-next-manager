import { Router } from "express";
import { callerAccount } from "../auth/account";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { getItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { claimEmailInvites } from "../lib/email-invites";
import { usableInviteLink } from "../lib/invite-links";
import { join } from "../lib/members";
import { roleIn } from "../lib/project-roles";
import { toSharedProject } from "../lib/shared-projects";
import { toWorkspace } from "../lib/workspaces";

/**
 * Joining a shared Project or a Workspace through an invite — see COLLABORATION.md,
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
    kind: link.scope.kind,
    name: link.metadata.name,
    role: link.role,
    currentRole: (await roleIn(link.scope, req.userId)) ?? null,
  });
});

// Answers with what was joined: `{ kind: "project", project }` or `{ kind: "workspace", workspace }`.
invitesRouter.post("/accept", async (req, res) => {
  const { scope, metadata, role: linkRole } = await usableInviteLink(bodyOf<TokenBody>(req.body).token);
  const role = await join(scope, req.userId, await callerAccount(req), linkRole, "link");

  if (scope.kind === "workspace") {
    res.json({ kind: "workspace", workspace: toWorkspace(scope.id, metadata, role) });
    return;
  }
  const membership = await getItem(userPk(req.userId), sortKeys.projectMembership.for(scope.id));
  // Joining directly never lowers what its Workspace already gives them.
  const effective = (await roleIn(scope, req.userId)) ?? role;
  res.json({ kind: "project", project: toSharedProject(scope.id, metadata, effective, membership) });
});

// Joins whatever the caller's verified email was invited to; the app calls it after signing in.
invitesRouter.post("/claim", async (req, res) => {
  res.json(await claimEmailInvites(req.userId, await callerAccount(req)));
});

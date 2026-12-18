import { Request, Router } from "express";
import { callerAccount } from "../auth/account";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { requireRole } from "../auth/project-access";
import { getItem, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, forbidden, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { ownLevel } from "../lib/levels";
import type { Need } from "../lib/project-roles";
import { workspaceScope } from "../lib/scopes";
import { spaceAccess } from "../lib/space-access";
import { createWorkspace, deleteWorkspace, listWorkspaceProjects, listWorkspaces, renameWorkspace, toWorkspace } from "../lib/workspaces";
import { chatsRouter, managerSettingsRouter } from "./chats";
import { budgetRouter } from "./budget";
import { driveRouter } from "./drive";
import { trackerRouter } from "./tracker";
import { inviteLinksRouter } from "./invite-links";
import { meetingsRouter } from "./meetings";
import { membersRouter } from "./members";
import { workspaceChatRouter } from "./team-chat";

/**
 * Workspaces: named groups, such as a company, whose people reach every
 * Project in them — see COLLABORATION.md. Only people use them; an agent
 * acting for someone sees none.
 */
export const workspacesRouter = Router();
workspacesRouter.use(requireUserId);

// The :workspaceId from this route, for the routers mounted under it.
const scopeOf = (req: Request) => workspaceScope((req.params as { workspaceId: string }).workspaceId);
workspacesRouter.use("/:workspaceId/members", membersRouter(scopeOf));
workspacesRouter.use("/:workspaceId/invite-links", inviteLinksRouter(scopeOf));
workspacesRouter.use("/:workspaceId/meetings", meetingsRouter(scopeOf));
/** The Workspace as a space, for someone on it whose role meets `need`. */
function workspaceSpace(req: Request, need: Need) {
  return spaceAccess(req.userId, "workspace", scopeOf(req).id, need, { shared: !isDelegated(req) });
}
workspacesRouter.use("/:workspaceId/drive", driveRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/budget", budgetRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/chats", chatsRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/manager", managerSettingsRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/tracker", trackerRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId", workspaceChatRouter(workspaceSpace));

interface WorkspaceFields {
  name?: string;
}

/** A name that isn't blank, trimmed. */
function nameFrom(body: WorkspaceFields): string {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) throw badRequest("name is required");
  return name;
}

workspacesRouter.get("/", async (req, res) => {
  res.json(isDelegated(req) ? [] : await listWorkspaces(req.userId));
});

workspacesRouter.post("/", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  const name = nameFrom(bodyOf<WorkspaceFields>(req.body));
  res.status(201).json(await createWorkspace(name, req.userId, await callerAccount(req)));
});

workspacesRouter.put("/:workspaceId", async (req, res) => {
  const role = await requireRole(req, scopeOf(req), "settings:edit");
  res.json(await renameWorkspace(scopeOf(req).id, nameFrom(bodyOf<WorkspaceFields>(req.body)), role));
});

// The caller's own ladder level for the Workspace (BUDGETS.md, Dashboards): anyone on it can place it.
workspacesRouter.put("/:workspaceId/level", async (req, res) => {
  const role = await requireRole(req, scopeOf(req), "settings:view");
  const priorityLevelId = await ownLevel(req.userId, bodyOf<{ priorityLevelId?: string | null }>(req.body).priorityLevelId ?? null);
  const lookup = await updateItem(userPk(req.userId), sortKeys.workspaceMembership.for(scopeOf(req).id), { priorityLevelId });
  const metadata = await getItem(workspacePk(scopeOf(req).id), METADATA_SK);
  if (!lookup || !metadata) throw notFound("Workspace");
  res.json(toWorkspace(scopeOf(req).id, metadata, role, lookup));
});

workspacesRouter.delete("/:workspaceId", async (req, res) => {
  await requireRole(req, scopeOf(req), "settings:edit");
  await deleteWorkspace(scopeOf(req).id);
  res.status(204).send();
});

workspacesRouter.get("/:workspaceId/projects", async (req, res) => {
  await requireRole(req, scopeOf(req), "settings:view");
  res.json(await listWorkspaceProjects(scopeOf(req).id, req.userId));
});

import { Request, Router } from "express";
import { callerAccount } from "../auth/account";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { requireRole } from "../auth/project-access";
import { getItem, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, forbidden, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { assertFilingAreas } from "../lib/areas";
import { ownLevel } from "../lib/levels";
import type { Need } from "../lib/project-roles";
import { workspaceScope } from "../lib/scopes";
import { spaceAccess } from "../lib/space-access";
import { workspaceToArea, workspaceToProject } from "../lib/space-conversion";
import { createWorkspace, deleteWorkspace, listWorkspaceProjects, listWorkspaces, renameWorkspace, toWorkspace } from "../lib/workspaces";
import { chatsRouter, managerSettingsRouter } from "./chats";
import { budgetRouter } from "./budget";
import { deadlinesRouter } from "./deadlines";
import { desksRouter } from "./desks";
import { driveRouter } from "./drive";
import { trackerRouter } from "./tracker";
import { inviteLinksRouter } from "./invite-links";
import { meetingsRouter } from "./meetings";
import { sprintsRouter } from "./sprints";
import { epicsRouter } from "./epics";
import { accessRequestsRouter } from "./access-requests";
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
workspacesRouter.use("/:workspaceId", accessRequestsRouter(scopeOf));
workspacesRouter.use("/:workspaceId/invite-links", inviteLinksRouter(scopeOf));
workspacesRouter.use("/:workspaceId/meetings", meetingsRouter(scopeOf));
workspacesRouter.use("/:workspaceId/sprints", sprintsRouter(scopeOf));
workspacesRouter.use("/:workspaceId/epics", epicsRouter(scopeOf));
/** The Workspace as a space, for someone on it whose role meets `need`. */
function workspaceSpace(req: Request, need: Need) {
  return spaceAccess(req.userId, "workspace", scopeOf(req).id, need, { shared: !isDelegated(req) });
}
workspacesRouter.use("/:workspaceId/drive", driveRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/budget", budgetRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/deadlines", deadlinesRouter(workspaceSpace));
workspacesRouter.use("/:workspaceId/desks", desksRouter(workspaceSpace));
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

// Turns a Workspace with no Projects into a shared Project (SPACES.md): its owner does.
workspacesRouter.post("/:workspaceId/make-project", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  await requireRole(req, scopeOf(req), "settings:edit");
  res.status(201).json(await workspaceToProject(req.userId, await callerAccount(req), scopeOf(req).id));
});

// Turns a Workspace into an Area (SPACES.md): its owner does, and everyone else leaves it.
workspacesRouter.post("/:workspaceId/make-area", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  await requireRole(req, scopeOf(req), "settings:edit");
  res.status(201).json(await workspaceToArea(req.userId, await callerAccount(req), scopeOf(req).id));
});

/** Saves the caller's own fields for a Workspace on their membership lookup: anyone on it can, and no one else sees them. */
async function saveOwn(req: Request, fields: Record<string, unknown>) {
  const role = await requireRole(req, scopeOf(req), "settings:view");
  const lookup = await updateItem(userPk(req.userId), sortKeys.workspaceMembership.for(scopeOf(req).id), fields);
  const metadata = await getItem(workspacePk(scopeOf(req).id), METADATA_SK);
  if (!lookup || !metadata) throw notFound("Workspace");
  return toWorkspace(scopeOf(req).id, metadata, role, lookup);
}

// The caller's own ladder level for the Workspace (BUDGETS.md, Dashboards).
workspacesRouter.put("/:workspaceId/level", async (req, res) => {
  const priorityLevelId = await ownLevel(req.userId, bodyOf<{ priorityLevelId?: string | null }>(req.body).priorityLevelId ?? null);
  res.json(await saveOwn(req, { priorityLevelId }));
});

// The Area the caller files the Workspace under, { areaIds: [] or [areaId] } (AREAS.md, Filing).
workspacesRouter.put("/:workspaceId/area", async (req, res) => {
  const areaIds = await assertFilingAreas(req.userId, bodyOf<{ areaIds?: unknown }>(req.body).areaIds);
  res.json(await saveOwn(req, { areaIds }));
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

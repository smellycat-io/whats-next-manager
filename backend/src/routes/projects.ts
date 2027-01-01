import { Request, Router } from "express";
import { randomUUID } from "crypto";
import { callerAccount } from "../auth/account";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { requireProjectRole, requireRole } from "../auth/project-access";
import {
  TableItem,
  getItem,
  projectPk,
  putItem,
  queryByPk,
  updateItem,
  userPk,
} from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, conflict, forbidden, notFound } from "../http/errors";
import { bodyOf, pickDefinedFields } from "../http/request-body";
import { WORKSPACE_FILING_MESSAGE, assertFilingAllowed, assertFilingAreas, filedUnder } from "../lib/areas";
import {
  SETTINGS_FIELDS,
  SharedProjectSettings,
  assertValidSettings,
  createSharedProject,
  deleteSharedProject,
  listSharedProjects,
  moveIntoWorkspace,
  renameWorkspaceListing,
  toSharedProject,
} from "../lib/shared-projects";
import type { Need } from "../lib/project-roles";
import type { SpaceAccess } from "../lib/spaces";
import { deletePersonalProject } from "../lib/personal-projects";
import { shareProject, unshareProject } from "../lib/project-sharing";
import { projectToArea, projectToWorkspace } from "../lib/space-conversion";
import { projectScope, workspaceScope } from "../lib/scopes";
import { spaceAccess } from "../lib/space-access";
import { chatsRouter, managerSettingsRouter } from "./chats";
import { budgetRouter } from "./budget";
import { deadlinesRouter } from "./deadlines";
import { desksRouter } from "./desks";
import { driveRouter } from "./drive";
import { trackerRouter } from "./tracker";
import { inviteLinksRouter } from "./invite-links";
import { membersRouter } from "./members";
import { sharedProjectTasksRouter } from "./tasks";
import { placeOrdersRouter } from "./place-orders";
import { projectSprintsRouter } from "./sprints";
import { ownLevel } from "../lib/levels";

interface ProjectFields extends Partial<SharedProjectSettings> {
  name?: string;
  areaIds?: string[];
  /** The caller's own ladder level for it; null clears it. */
  priorityLevelId?: string | null;
  shared?: boolean;
  /** Puts a new or newly shared Project in this Workspace; implies shared. */
  workspaceId?: string;
}

interface WorkRoleFields {
  isWorkRole?: boolean;
  marketRateMin?: number;
  marketRateMax?: number;
}

function toProject(item: TableItem) {
  return {
    id: sortKeys.project.idOf(item),
    name: item.name,
    areaIds: filedUnder(item),
    // The market-rate range is a reference for what a work role is worth,
    // only meaningful when isWorkRole is true. What is actually charged
    // lives on CONTRACT (see CLIENTS-INVOICING.md). Normalized to
    // null/false here so API consumers don't have to check for presence.
    isWorkRole: item.isWorkRole ?? false,
    marketRateMin: item.marketRateMin ?? null,
    marketRateMax: item.marketRateMax ?? null,
    priorityLevelId: item.priorityLevelId ?? null,
    shared: false,
    role: null,
    settings: null,
    workspaceId: null,
  };
}

/**
 * Whether the id is a shared Project rather than one of the caller's
 * personal ones. Delegated requests never reach shared Projects. Whether
 * the caller may use it is requireProjectRole's to say.
 */
async function isSharedProject(req: Request, projectId: string): Promise<boolean> {
  if (isDelegated(req)) return false;
  return (await getItem(projectPk(projectId), METADATA_SK)) !== undefined;
}

/** Checks the caller can add Projects to a Workspace: Owners, Managers and Staff can (PERMISSIONS.md). */
async function assertCanAddToWorkspace(req: Request, workspaceId: string | undefined): Promise<void> {
  if (workspaceId) await requireRole(req, workspaceScope(workspaceId), "projects:edit");
}

/** A shared Project as a space, for someone on it whose role meets `need`, or the caller's own project. */
function projectSpace(req: Request, need: Need): Promise<SpaceAccess> {
  return spaceAccess(req.userId, "project", (req.params as { projectId: string }).projectId, need, { shared: !isDelegated(req) });
}

export const projectsRouter = Router();
projectsRouter.use(requireUserId);
// The :projectId from this route, for the routers mounted under it.
const scopeOf = (req: Request) => projectScope((req.params as { projectId: string }).projectId);
projectsRouter.use("/:projectId/tasks", sharedProjectTasksRouter);
projectsRouter.use("/:projectId/sprints", projectSprintsRouter);
projectsRouter.use("/:projectId/place-orders", placeOrdersRouter);
projectsRouter.use("/:projectId/members", membersRouter(scopeOf));
projectsRouter.use("/:projectId/invite-links", inviteLinksRouter(scopeOf));
projectsRouter.use("/:projectId/drive", driveRouter(projectSpace));
projectsRouter.use("/:projectId/budget", budgetRouter(projectSpace));
projectsRouter.use("/:projectId/deadlines", deadlinesRouter(projectSpace));
projectsRouter.use("/:projectId/desks", desksRouter(projectSpace));
projectsRouter.use("/:projectId/chats", chatsRouter(projectSpace));
projectsRouter.use("/:projectId/manager", managerSettingsRouter(projectSpace));
projectsRouter.use("/:projectId/tracker", trackerRouter(projectSpace));

projectsRouter.get("/", async (req, res) => {
  const personal = (await queryByPk(userPk(req.userId), sortKeys.project.prefix)).map(toProject);
  const shared = isDelegated(req) ? [] : await listSharedProjects(req.userId);
  res.json([...personal, ...shared]);
});

projectsRouter.post("/", async (req, res) => {
  const { name, shared, workspaceId, ...fields } = bodyOf<ProjectFields>(req.body);
  if (!name) throw badRequest("name is required");
  const areaIds = await assertFilingAreas(req.userId, fields.areaIds ?? []);
  if (workspaceId && areaIds.length) throw badRequest(WORKSPACE_FILING_MESSAGE);

  if (shared || workspaceId) {
    if (isDelegated(req)) throw forbidden();
    await assertCanAddToWorkspace(req, workspaceId);
    const owner = await callerAccount(req);
    res.status(201).json(await createSharedProject({ name, ownerId: req.userId, owner, areaIds, workspaceId }));
    return;
  }
  const item: TableItem = {
    pk: userPk(req.userId),
    sk: sortKeys.project.for(randomUUID()),
    type: "PROJECT",
    name,
    areaIds,
  };
  await putItem(item);
  res.status(201).json(toProject(item));
});

projectsRouter.put("/:id", async (req, res) => {
  const body = bodyOf<ProjectFields>(req.body);
  if (body.areaIds !== undefined) await assertFilingAreas(req.userId, body.areaIds);
  const priorityLevelId = await ownLevel(req.userId, body.priorityLevelId);

  if (!(await isSharedProject(req, req.params.id))) {
    const updates = { ...pickDefinedFields(body, ["name", "areaIds"]), ...(priorityLevelId !== undefined && { priorityLevelId }) };
    const updated = await updateItem(userPk(req.userId), sortKeys.project.for(req.params.id), updates);
    if (!updated) throw notFound("Project");
    res.json(toProject(updated));
    return;
  }

  // On a shared Project, the name and settings are the owners' to change;
  // anyone can file it under their own Areas and place it on their ladder.
  const projectId = req.params.id;
  const projectUpdates = pickDefinedFields(body, ["name", ...SETTINGS_FIELDS]);
  const changesProject = Object.keys(projectUpdates).length > 0;
  const role = await requireProjectRole(req, projectId, changesProject ? "settings:edit" : "settings:view");
  await assertValidSettings(projectId, projectUpdates);
  const current = await getItem(projectPk(projectId), METADATA_SK);
  if (!current) throw notFound("Project");
  if (body.areaIds !== undefined) assertFilingAllowed(current, body.areaIds);

  const metadata = await updateItem(projectPk(projectId), METADATA_SK, projectUpdates);
  if (!metadata) throw notFound("Project");
  if (projectUpdates.name) await renameWorkspaceListing(metadata, projectId);

  // The caller's lookup holds only their private Areas and ladder level;
  // someone reaching the Project through its Workspace may not have one yet.
  const lookupSk = sortKeys.projectMembership.for(projectId);
  const own = { ...pickDefinedFields(body, ["areaIds"]), ...(priorityLevelId !== undefined && { priorityLevelId }) };
  if (Object.keys(own).length) {
    const lookup = await getItem(userPk(req.userId), lookupSk);
    if (lookup) await updateItem(lookup.pk, lookup.sk, own);
    else await putItem({ pk: userPk(req.userId), sk: lookupSk, type: "PROJECT_MEMBERSHIP", areaIds: [], ...own, priorityLevelId: priorityLevelId ?? undefined });
  }
  res.json(toSharedProject(projectId, metadata, role, await getItem(userPk(req.userId), lookupSk)));
});

// Sets or clears work-role status and the market-rate range — see
// CLIENTS-INVOICING.md. Turning isWorkRole off clears the range entirely
// (REMOVE, not just zeroed) rather than leaving stale numbers behind on a
// Project that's no longer a work role. Personal projects only.
projectsRouter.put("/:id/work-role", async (req, res) => {
  const body = bodyOf<WorkRoleFields>(req.body);
  const updates: Record<string, unknown> =
    body.isWorkRole === false
      ? {
          isWorkRole: false,
          marketRateMin: null,
          marketRateMax: null,
        }
      : {
          isWorkRole: true,
          ...pickDefinedFields(body, ["marketRateMin", "marketRateMax"]),
        };

  const updated = await updateItem(userPk(req.userId), sortKeys.project.for(req.params.id), updates);
  if (!updated) throw notFound("Project");
  res.json(toProject(updated));
});

// Moves a personal project into its own partition and makes it shared.
projectsRouter.post("/:id/share", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  const { workspaceId } = bodyOf<ProjectFields>(req.body ?? {});
  // A share that failed partway carries on while the personal copy remains.
  const personalCopy = await getItem(userPk(req.userId), sortKeys.project.for(req.params.id));
  if (!personalCopy && (await isSharedProject(req, req.params.id))) throw conflict("The project is already shared");
  await assertCanAddToWorkspace(req, workspaceId);
  res.json(await shareProject(req.userId, await callerAccount(req), req.params.id, workspaceId));
});

// Puts a shared Project into a Workspace: its owner does, as a member or owner there.
projectsRouter.post("/:id/workspace", async (req, res) => {
  const { workspaceId } = bodyOf<ProjectFields>(req.body ?? {});
  if (!workspaceId) throw badRequest("workspaceId is required");
  await requireProjectRole(req, req.params.id, "settings:edit");
  await assertCanAddToWorkspace(req, workspaceId);
  res.json(await moveIntoWorkspace(req.params.id, workspaceId, req.userId));
});

// Turns a project into a Workspace holding it as its first Project (SPACES.md): the owner of a personal or shared project in no Workspace does.
projectsRouter.post("/:id/make-workspace", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  if (!(await getItem(userPk(req.userId), sortKeys.project.for(req.params.id)))) await requireProjectRole(req, req.params.id, "settings:edit");
  res.status(201).json(await projectToWorkspace(req.userId, await callerAccount(req), req.params.id));
});

// Turns a project in no Workspace into an Area (SPACES.md): its owner does, and everyone else leaves it.
projectsRouter.post("/:id/make-area", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  if (!(await getItem(userPk(req.userId), sortKeys.project.for(req.params.id)))) await requireProjectRole(req, req.params.id, "settings:edit");
  res.status(201).json(await projectToArea(req.userId, req.params.id));
});

// Makes a shared Project personal again, once its owner is the only one on it.
projectsRouter.post("/:id/unshare", async (req, res) => {
  await requireProjectRole(req, req.params.id, "settings:edit");
  res.json(toProject(await unshareProject(req.userId, req.params.id)));
});

projectsRouter.delete("/:id", async (req, res) => {
  if (await isSharedProject(req, req.params.id)) {
    await requireProjectRole(req, req.params.id, "settings:edit");
    await deleteSharedProject(req.params.id);
  } else {
    await deletePersonalProject(req.userId, req.params.id);
  }
  res.status(204).send();
});

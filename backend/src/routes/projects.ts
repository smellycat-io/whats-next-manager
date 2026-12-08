import { Request, Router } from "express";
import { randomUUID } from "crypto";
import { callerAccount } from "../auth/account";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { requireProjectRole } from "../auth/project-access";
import {
  TableItem,
  deleteItem,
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
import { assertAtMostOneWorkArea } from "../lib/areas";
import {
  SETTINGS_FIELDS,
  SharedProjectSettings,
  assertValidSettings,
  createSharedProject,
  deleteSharedProject,
  listSharedProjects,
  toSharedProject,
} from "../lib/shared-projects";
import { shareProject, unshareProject } from "../lib/project-sharing";
import { projectInviteLinksRouter } from "./project-invite-links";
import { projectMembersRouter } from "./project-members";
import { sharedProjectTasksRouter } from "./tasks";

interface ProjectFields extends Partial<SharedProjectSettings> {
  name?: string;
  areaIds?: string[];
  shared?: boolean;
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
    areaIds: (item.areaIds as string[] | undefined) ?? [],
    // The market-rate range is a reference for what a work role is worth,
    // only meaningful when isWorkRole is true. What is actually charged
    // lives on CONTRACT (see CLIENTS-INVOICING.md). Normalized to
    // null/false here so API consumers don't have to check for presence.
    isWorkRole: item.isWorkRole ?? false,
    marketRateMin: item.marketRateMin ?? null,
    marketRateMax: item.marketRateMax ?? null,
    shared: false,
    role: null,
    settings: null,
  };
}

/**
 * The caller's reverse lookup for a shared Project, or undefined when the
 * id isn't a shared Project they're on (it may be one of their personal
 * ones). Delegated requests never reach shared Projects.
 */
async function sharedMembership(req: Request, projectId: string): Promise<TableItem | undefined> {
  if (isDelegated(req)) return undefined;
  return getItem(userPk(req.userId), sortKeys.projectMembership.for(projectId));
}

export const projectsRouter = Router();
projectsRouter.use(requireUserId);
projectsRouter.use("/:projectId/tasks", sharedProjectTasksRouter);
projectsRouter.use("/:projectId/members", projectMembersRouter);
projectsRouter.use("/:projectId/invite-links", projectInviteLinksRouter);

projectsRouter.get("/", async (req, res) => {
  const personal = (await queryByPk(userPk(req.userId), sortKeys.project.prefix)).map(toProject);
  const shared = isDelegated(req) ? [] : await listSharedProjects(req.userId);
  res.json([...personal, ...shared]);
});

projectsRouter.post("/", async (req, res) => {
  const { name, areaIds = [], shared } = bodyOf<ProjectFields>(req.body);
  if (!name) throw badRequest("name is required");
  await assertAtMostOneWorkArea(req.userId, areaIds);

  if (shared) {
    res.status(201).json(await createSharedProject(name, req.userId, await callerAccount(req), areaIds));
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
  if (body.areaIds) await assertAtMostOneWorkArea(req.userId, body.areaIds);

  const membership = await sharedMembership(req, req.params.id);
  if (!membership) {
    const updates = pickDefinedFields(body, ["name", "areaIds"]);
    const updated = await updateItem(userPk(req.userId), sortKeys.project.for(req.params.id), updates);
    if (!updated) throw notFound("Project");
    res.json(toProject(updated));
    return;
  }

  // On a shared Project, the name and settings are the owners' to change;
  // anyone can file it under their own Areas.
  const projectId = req.params.id;
  const projectUpdates = pickDefinedFields(body, ["name", ...SETTINGS_FIELDS]);
  const changesProject = Object.keys(projectUpdates).length > 0;
  const role = await requireProjectRole(req, projectId, changesProject ? "owner" : "viewer");
  await assertValidSettings(projectId, projectUpdates);

  const metadata = await updateItem(projectPk(projectId), METADATA_SK, projectUpdates);
  if (!metadata) throw notFound("Project");
  const updatedMembership = body.areaIds
    ? await updateItem(userPk(req.userId), membership.sk, { areaIds: body.areaIds })
    : membership;
  res.json(toSharedProject(projectId, metadata, role, updatedMembership));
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
  // A share that failed partway carries on while the personal copy remains.
  const personalCopy = await getItem(userPk(req.userId), sortKeys.project.for(req.params.id));
  if (!personalCopy && (await sharedMembership(req, req.params.id))) throw conflict("The project is already shared");
  res.json(await shareProject(req.userId, await callerAccount(req), req.params.id));
});

// Makes a shared Project personal again, once its owner is the only one on it.
projectsRouter.post("/:id/unshare", async (req, res) => {
  await requireProjectRole(req, req.params.id, "owner");
  res.json(toProject(await unshareProject(req.userId, req.params.id)));
});

projectsRouter.delete("/:id", async (req, res) => {
  if (await sharedMembership(req, req.params.id)) {
    await requireProjectRole(req, req.params.id, "owner");
    await deleteSharedProject(req.params.id);
  } else {
    const deleted = await deleteItem(userPk(req.userId), sortKeys.project.for(req.params.id));
    if (!deleted) throw notFound("Project");
  }
  res.status(204).send();
});

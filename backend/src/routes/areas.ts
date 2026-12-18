import { Request, Router } from "express";
import { randomUUID } from "crypto";
import { requireUserId } from "../auth/current-user";
import {
  TableItem,
  deleteItem,
  getItem,
  putItem,
  queryByPk,
  updateItem,
  userPk,
} from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertOneOf, bodyOf, pickDefinedFields } from "../http/request-body";
import {
  AREA_KINDS,
  AreaKind,
  DEFAULT_AREA_KIND,
  activeAreas,
  assertCanBecomeWorkArea,
  isArchived,
  kindOf,
} from "../lib/areas";
import { createDriveItem, moveDriveIntoFolder, personalDrive } from "../lib/drive";
import { spaceAccess } from "../lib/space-access";
import { SpaceAccess, deleteSpaceContent, spaceFrom } from "../lib/spaces";
import { chatsRouter, managerSettingsRouter } from "./chats";
import { budgetRouter } from "./budget";
import { driveRouter } from "./drive";

interface AreaFields {
  name: string;
  kind: AreaKind;
  defaultPriorityLevelId: string;
}

function toArea(item: TableItem) {
  return {
    id: sortKeys.area.idOf(item),
    name: item.name,
    kind: kindOf(item),
    defaultPriorityLevelId: item.defaultPriorityLevelId,
    // Only ever present on shared Areas (sparse GSI1 — household sharing, see ROADMAP.md);
    // normalized to null here so API consumers always see the field rather
    // than having to check for its absence.
    sharedWorkspaceId: item.sharedWorkspaceId ?? null,
    archived: isArchived(item),
  };
}

/** The Area as a space, once it's found among the caller's own. */
function areaSpace(req: Request): Promise<SpaceAccess> {
  return spaceAccess(req.userId, "area", (req.params as { areaId: string }).areaId, "settings:edit");
}

export const areasRouter = Router();
areasRouter.use(requireUserId);
areasRouter.use("/:areaId/drive", driveRouter(areaSpace));
areasRouter.use("/:areaId/budget", budgetRouter(areaSpace));
areasRouter.use("/:areaId/chats", chatsRouter(areaSpace));
areasRouter.use("/:areaId/manager", managerSettingsRouter(areaSpace));

areasRouter.get("/", async (req, res) => {
  // Personal Areas only. Areas shared to this user through household
  // sharing (ROADMAP.md) would need a membership → GSI1 lookup, not built.
  // Archived ones only when asked for (?archived=true), to restore them.
  const items = req.query.archived === "true" ? await queryByPk(userPk(req.userId), sortKeys.area.prefix) : await activeAreas(req.userId);
  res.json(items.map(toArea));
});

areasRouter.post("/", async (req, res) => {
  const { name, kind = DEFAULT_AREA_KIND, defaultPriorityLevelId } = bodyOf<AreaFields>(req.body);
  if (!name || !defaultPriorityLevelId) {
    throw badRequest("name and defaultPriorityLevelId are required");
  }
  assertOneOf(kind, AREA_KINDS, "kind");

  const item: TableItem = {
    pk: userPk(req.userId),
    sk: sortKeys.area.for(randomUUID()),
    type: "AREA",
    name,
    kind,
    defaultPriorityLevelId,
  };
  await putItem(item);
  res.status(201).json(toArea(item));
});

areasRouter.put("/:id", async (req, res) => {
  const body = bodyOf<AreaFields>(req.body);
  assertOneOf(body.kind, AREA_KINDS, "kind");
  if (body.kind === "work") await assertCanBecomeWorkArea(req.userId, req.params.id);

  const updates = pickDefinedFields(body, ["name", "kind", "defaultPriorityLevelId"]);
  const updated = await updateItem(userPk(req.userId), sortKeys.area.for(req.params.id), updates);
  if (!updated) throw notFound("Area");
  res.json(toArea(updated));
});

// Sets or clears sharedWorkspaceId — household sharing, see ROADMAP.md. Body:
// { sharedWorkspaceId: "<id>" } to share, { sharedWorkspaceId: null } (or
// omitted) to unshare. Unsharing removes the attribute entirely rather
// than setting it to a null value, so GSI1's sparse index excludes it
// again (see updateItem in db/client.ts).
areasRouter.put("/:id/share", async (req, res) => {
  const { sharedWorkspaceId } = bodyOf<{ sharedWorkspaceId: string | null }>(req.body);
  const updated = await updateItem(userPk(req.userId), sortKeys.area.for(req.params.id), {
    sharedWorkspaceId: sharedWorkspaceId ?? null,
  });
  if (!updated) throw notFound("Area");
  res.json(toArea(updated));
});

/**
 * Archives an Area: it and the tasks filed only under it are hidden until
 * it's restored. Body: { documents: "keep" | "home" }. "home" moves its
 * Documents into a new folder, named after it, in Home's Documents.
 */
areasRouter.post("/:id/archive", async (req, res) => {
  const { documents = "keep" } = bodyOf<{ documents: "keep" | "home" }>(req.body);
  assertOneOf(documents, ["keep", "home"] as const, "documents");
  const pk = userPk(req.userId);
  const sk = sortKeys.area.for(req.params.id);
  const area = await getItem(pk, sk);
  if (!area) throw notFound("Area");
  if (documents === "home") {
    const home = personalDrive(req.userId, "home", req.userId);
    const folder = await createDriveItem(home, req.userId, { kind: "folder", name: area.name as string });
    await moveDriveIntoFolder(personalDrive(req.userId, "area", req.params.id), home, home.items.idOf(folder));
  }
  res.json(toArea((await updateItem(pk, sk, { archivedAt: new Date().toISOString() }))!));
});

/** Restores an archived Area, with its tasks. */
areasRouter.post("/:id/restore", async (req, res) => {
  const updated = await updateItem(userPk(req.userId), sortKeys.area.for(req.params.id), { archivedAt: null });
  if (!updated) throw notFound("Area");
  res.json(toArea(updated));
});

areasRouter.delete("/:id", async (req, res) => {
  const deleted = await deleteItem(userPk(req.userId), sortKeys.area.for(req.params.id));
  if (!deleted) throw notFound("Area");
  await deleteSpaceContent(spaceFrom({ kind: "area", id: req.params.id, ownerId: req.userId }));
  res.status(204).send();
});

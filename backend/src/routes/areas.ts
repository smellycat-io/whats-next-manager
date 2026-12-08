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
  assertCanBecomeWorkArea,
  kindOf,
} from "../lib/areas";
import { SpaceAccess, deleteSpaceContent, spaceFrom } from "../lib/spaces";
import { chatsRouter, managerSettingsRouter } from "./chats";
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
  };
}

/** The Area as a space, once it's found among the caller's own. */
async function areaSpace(req: Request): Promise<SpaceAccess> {
  const areaId = (req.params as { areaId: string }).areaId;
  if (!(await getItem(userPk(req.userId), sortKeys.area.for(areaId)))) throw notFound("Area");
  return { space: spaceFrom({ kind: "area", id: areaId, ownerId: req.userId }), role: "owner" };
}

export const areasRouter = Router();
areasRouter.use(requireUserId);
areasRouter.use("/:areaId/drive", driveRouter(areaSpace));
areasRouter.use("/:areaId/chats", chatsRouter(areaSpace));
areasRouter.use("/:areaId/manager", managerSettingsRouter(areaSpace));

areasRouter.get("/", async (req, res) => {
  // Personal Areas only. Areas shared to this user through household
  // sharing (ROADMAP.md) would need a membership → GSI1 lookup, not built.
  const items = await queryByPk(userPk(req.userId), sortKeys.area.prefix);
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

areasRouter.delete("/:id", async (req, res) => {
  const deleted = await deleteItem(userPk(req.userId), sortKeys.area.for(req.params.id));
  if (!deleted) throw notFound("Area");
  await deleteSpaceContent(spaceFrom({ kind: "area", id: req.params.id, ownerId: req.userId }));
  res.status(204).send();
});

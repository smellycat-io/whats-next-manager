import { type Request, Router } from "express";
import { notFound } from "../http/errors";
import { hiddenDocuments } from "../lib/desk-access";
import { bodyOf } from "../http/request-body";
import {
  DriveItemFields,
  UploadFields,
  createDriveItem,
  deleteDriveItem,
  driveItem,
  driveItems,
  fileDownloadUrl,
  finishUpload,
  startUpload,
  toDriveItem,
  updateDriveItem,
} from "../lib/drive";
import type { SpaceOf } from "../lib/spaces";

/**
 * A space's Documents: the documents section's view reads them, its edit
 * changes them (PERMISSIONS.md). The folders of desks someone isn't on,
 * and what's in them, are hidden from them (desk-access.ts): not found,
 * like a missing item.
 */
export function driveRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });

  async function driveOf(req: Request, level: "view" | "edit") {
    const { space } = await spaceOf(req, `documents:${level}`);
    const hidden = await hiddenDocuments(space, [req.userId]);
    /** Refuses an item, or a folder to put one in, that's hidden. */
    const assertSeen = (itemId: unknown) => {
      if (typeof itemId === "string" && hidden.has(itemId)) throw notFound("Item");
    };
    return { drive: space.drive, hidden, assertSeen };
  }

  // Every item they see, without note bodies: the client builds the folder tree.
  router.get("/", async (req, res) => {
    const { drive, hidden } = await driveOf(req, "view");
    res.json((await driveItems(drive)).filter((item) => !hidden.has(drive.items.idOf(item))).map((item) => toDriveItem(drive, item)));
  });

  router.get("/:itemId", async (req, res) => {
    const { drive, assertSeen } = await driveOf(req, "view");
    assertSeen(req.params.itemId);
    res.json(toDriveItem(drive, await driveItem(drive, req.params.itemId as string), true));
  });

  router.post("/", async (req, res) => {
    const { drive, assertSeen } = await driveOf(req, "edit");
    const fields = bodyOf<DriveItemFields>(req.body);
    assertSeen(fields.parentId);
    const item = await createDriveItem(drive, req.userId, fields);
    res.status(201).json(toDriveItem(drive, item, true));
  });

  // A file: its item and the URL to PUT it to; then /:itemId/uploaded once it's there.
  router.post("/uploads", async (req, res) => {
    const { drive, assertSeen } = await driveOf(req, "edit");
    const { name, parentId, mimeType, size } = bodyOf<UploadFields>(req.body);
    assertSeen(parentId);
    const { item, uploadUrl } = await startUpload(drive, req.userId, { name, parentId, mimeType, size });
    res.status(201).json({ item: toDriveItem(drive, item), uploadUrl });
  });

  router.post("/:itemId/uploaded", async (req, res) => {
    const { drive, assertSeen } = await driveOf(req, "edit");
    assertSeen(req.params.itemId);
    res.json(toDriveItem(drive, await finishUpload(drive, req.params.itemId as string)));
  });

  router.get("/:itemId/download", async (req, res) => {
    const { drive, assertSeen } = await driveOf(req, "view");
    assertSeen(req.params.itemId);
    res.json({ url: await fileDownloadUrl(drive, req.params.itemId as string) });
  });

  router.put("/:itemId", async (req, res) => {
    const { drive, assertSeen } = await driveOf(req, "edit");
    const { name, parentId, body } = bodyOf<DriveItemFields>(req.body);
    assertSeen(req.params.itemId);
    assertSeen(parentId);
    const item = await updateDriveItem(drive, req.params.itemId as string, req.userId, { name, parentId, body });
    res.json(toDriveItem(drive, item, true));
  });

  router.delete("/:itemId", async (req, res) => {
    const { drive, hidden, assertSeen } = await driveOf(req, "edit");
    assertSeen(req.params.itemId);
    await deleteDriveItem(drive, req.params.itemId as string, hidden);
    res.status(204).send();
  });

  return router;
}

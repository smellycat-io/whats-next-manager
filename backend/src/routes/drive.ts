import { Router } from "express";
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

/** A space's Documents: the documents section's view reads them, its edit changes them (PERMISSIONS.md). */
export function driveRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  const driveOf = async (req: Parameters<SpaceOf>[0], level: "view" | "edit") => (await spaceOf(req, `documents:${level}`)).space.drive;

  // Every item, without note bodies: the client builds the folder tree.
  router.get("/", async (req, res) => {
    const drive = await driveOf(req, "view");
    res.json((await driveItems(drive)).map((item) => toDriveItem(drive, item)));
  });

  router.get("/:itemId", async (req, res) => {
    const drive = await driveOf(req, "view");
    res.json(toDriveItem(drive, await driveItem(drive, req.params.itemId as string), true));
  });

  router.post("/", async (req, res) => {
    const drive = await driveOf(req, "edit");
    const item = await createDriveItem(drive, req.userId, bodyOf<DriveItemFields>(req.body));
    res.status(201).json(toDriveItem(drive, item, true));
  });

  // A file: its item and the URL to PUT it to; then /:itemId/uploaded once it's there.
  router.post("/uploads", async (req, res) => {
    const drive = await driveOf(req, "edit");
    const { name, parentId, mimeType, size } = bodyOf<UploadFields>(req.body);
    const { item, uploadUrl } = await startUpload(drive, req.userId, { name, parentId, mimeType, size });
    res.status(201).json({ item: toDriveItem(drive, item), uploadUrl });
  });

  router.post("/:itemId/uploaded", async (req, res) => {
    const drive = await driveOf(req, "edit");
    res.json(toDriveItem(drive, await finishUpload(drive, req.params.itemId as string)));
  });

  router.get("/:itemId/download", async (req, res) => {
    const drive = await driveOf(req, "view");
    res.json({ url: await fileDownloadUrl(drive, req.params.itemId as string) });
  });

  router.put("/:itemId", async (req, res) => {
    const drive = await driveOf(req, "edit");
    const { name, parentId, body } = bodyOf<DriveItemFields>(req.body);
    const item = await updateDriveItem(drive, req.params.itemId as string, req.userId, { name, parentId, body });
    res.json(toDriveItem(drive, item, true));
  });

  router.delete("/:itemId", async (req, res) => {
    await deleteDriveItem(await driveOf(req, "edit"), req.params.itemId as string);
    res.status(204).send();
  });

  return router;
}

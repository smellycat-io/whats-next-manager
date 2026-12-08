import { Request, Router } from "express";
import { bodyOf } from "../http/request-body";
import { ProjectRole } from "../lib/project-roles";
import {
  Drive,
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

/**
 * Finds the request's space's Drive, checking the caller has at least
 * `minimum` there; personal spaces are their owner's alone.
 */
export type DriveOf = (req: Request, minimum: ProjectRole) => Promise<Drive>;

/** Viewers read a Drive; members and owners change it (AI-MANAGER.md). */
export function driveRouter(driveOf: DriveOf): Router {
  const router = Router({ mergeParams: true });

  // Every item, without note bodies: the client builds the folder tree.
  router.get("/", async (req, res) => {
    const drive = await driveOf(req, "viewer");
    res.json((await driveItems(drive)).map((item) => toDriveItem(drive, item)));
  });

  router.get("/:itemId", async (req, res) => {
    const drive = await driveOf(req, "viewer");
    res.json(toDriveItem(drive, await driveItem(drive, req.params.itemId as string), true));
  });

  router.post("/", async (req, res) => {
    const drive = await driveOf(req, "member");
    const item = await createDriveItem(drive, req.userId, bodyOf<DriveItemFields>(req.body));
    res.status(201).json(toDriveItem(drive, item, true));
  });

  // A file: its item and the URL to PUT it to; then /:itemId/uploaded once it's there.
  router.post("/uploads", async (req, res) => {
    const drive = await driveOf(req, "member");
    const { name, parentId, mimeType, size } = bodyOf<UploadFields>(req.body);
    const { item, uploadUrl } = await startUpload(drive, req.userId, { name, parentId, mimeType, size });
    res.status(201).json({ item: toDriveItem(drive, item), uploadUrl });
  });

  router.post("/:itemId/uploaded", async (req, res) => {
    const drive = await driveOf(req, "member");
    res.json(toDriveItem(drive, await finishUpload(drive, req.params.itemId as string)));
  });

  router.get("/:itemId/download", async (req, res) => {
    const drive = await driveOf(req, "viewer");
    res.json({ url: await fileDownloadUrl(drive, req.params.itemId as string) });
  });

  router.put("/:itemId", async (req, res) => {
    const drive = await driveOf(req, "member");
    const { name, parentId, body } = bodyOf<DriveItemFields>(req.body);
    const item = await updateDriveItem(drive, req.params.itemId as string, req.userId, { name, parentId, body });
    res.json(toDriveItem(drive, item, true));
  });

  router.delete("/:itemId", async (req, res) => {
    await deleteDriveItem(await driveOf(req, "member"), req.params.itemId as string);
    res.status(204).send();
  });

  return router;
}

import { Request, Router } from "express";
import { bodyOf } from "../http/request-body";
import { ProjectRole } from "../lib/project-roles";
import { Drive, DriveItemFields, createDriveItem, deleteDriveItem, driveItem, driveItems, toDriveItem, updateDriveItem } from "../lib/drive";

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

import { Router } from "express";
import type { DeskInput } from "life-dashboard-shared-types";
import { bodyOf } from "../http/request-body";
import { addDesk, deleteDesk, listDesks, updateDesk } from "../lib/desks";
import type { SpaceOf } from "../lib/spaces";

/**
 * A Workspace's or project's desks (DESKS.md, Permissions): whoever can
 * see its manager sees them; owners and managers make, change and delete
 * them, since what a desk covers steers its manager.
 */
export function desksRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "manager:view");
    res.json(await listDesks(space, req.userId));
  });

  router.post("/", async (req, res) => {
    const { space } = await spaceOf(req, "settings:edit");
    res.status(201).json(await addDesk(space, req.userId, bodyOf<DeskInput>(req.body)));
  });

  router.put("/:deskId", async (req, res) => {
    const { space } = await spaceOf(req, "settings:edit");
    res.json(await updateDesk(space, req.userId, req.params.deskId as string, bodyOf<DeskInput>(req.body)));
  });

  router.delete("/:deskId", async (req, res) => {
    const { space } = await spaceOf(req, "settings:edit");
    await deleteDesk(space, req.params.deskId as string);
    res.status(204).send();
  });

  return router;
}

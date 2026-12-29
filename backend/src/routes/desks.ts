import { Router } from "express";
import type { DeskInput } from "life-dashboard-shared-types";
import { bodyOf } from "../http/request-body";
import { seenDesk } from "../lib/desk-access";
import { addDesk, deleteDesk, handleGap, listDesks, updateDesk } from "../lib/desks";
import { GAP_CHECK_QUESTION } from "../manager/desk";
import { startManagerChat } from "./chats";
import type { SpaceOf } from "../lib/spaces";

/**
 * A Workspace's or project's desks (DESKS.md, Permissions): whoever can
 * see its manager sees them, but for desks they aren't on (desk-access.ts);
 * owners and managers make, change and delete them, since what a desk
 * covers steers its manager.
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
    await seenDesk(space, req.userId, req.params.deskId as string);
    res.json(await updateDesk(space, req.userId, req.params.deskId as string, bodyOf<DeskInput>(req.body)));
  });

  // A gap check (DESKS.md, How it works): a desk chat whose reply records what's missing → { chat, messages }.
  router.post("/:deskId/gaps/check", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    const deskId = req.params.deskId as string;
    await seenDesk(space, req.userId, deskId);
    res.status(201).json(await startManagerChat(space, req.userId, { text: GAP_CHECK_QUESTION, deskId }, "gaps"));
  });

  // Research it or Add a task marks a gap handled: { handled: true } → the desk.
  router.put("/:deskId/gaps/:gapId", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    await seenDesk(space, req.userId, req.params.deskId as string);
    res.json(await handleGap(space, req.userId, req.params.deskId as string, req.params.gapId as string));
  });

  router.delete("/:deskId", async (req, res) => {
    const { space } = await spaceOf(req, "settings:edit");
    await seenDesk(space, req.userId, req.params.deskId as string);
    await deleteDesk(space, req.params.deskId as string);
    res.status(204).send();
  });

  return router;
}

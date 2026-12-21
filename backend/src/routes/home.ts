import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { callerAccount } from "../auth/account";
import { notFound } from "../http/errors";
import { homeBudget } from "../lib/budget";
import { homeDeadlines } from "../lib/deadlines";
import { rememberAccount } from "../manager/home";
import { spaceAccess } from "../lib/space-access";
import type { SpaceAccess } from "../lib/spaces";
import { chatsRouter, managerSettingsRouter } from "./chats";
import { driveRouter } from "./drive";

/**
 * The person's Home (HOME.md), at /homes/me: its Documents and its
 * manager, which works across all their spaces. No one else's Home is
 * reachable, and agents acting for someone can't reach it (delegation.ts
 * lists no /homes routes).
 */
function homeSpace(req: Request): Promise<SpaceAccess> {
  if ((req.params as { homeId: string }).homeId !== "me") throw notFound("Home");
  return spaceAccess(req.userId, "home", req.userId, "settings:edit");
}

export const homesRouter = Router();
homesRouter.use(requireUserId);
homesRouter.use("/:homeId/drive", driveRouter(homeSpace));
// Each question keeps the person's email and name current for the manager (home.ts, rememberAccount).
homesRouter.post(["/:homeId/chats", "/:homeId/chats/:chatId/messages"], async (req, _res, next) => {
  await rememberAccount(req.userId, await callerAccount(req));
  next();
});
homesRouter.use("/:homeId/chats", chatsRouter(homeSpace));
homesRouter.use("/:homeId/manager", managerSettingsRouter(homeSpace));

// Home's budget: every space the person can see, each counted once (HOME.md).
homesRouter.get("/:homeId/budget", async (req, res) => {
  await homeSpace(req);
  res.json(await homeBudget(req.userId));
});

// Home's calendar: every deadline the person can see (DEADLINES.md).
homesRouter.get("/:homeId/deadlines", async (req, res) => {
  await homeSpace(req);
  res.json(await homeDeadlines(req.userId));
});


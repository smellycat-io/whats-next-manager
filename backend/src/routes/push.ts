import { Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { forbidden, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { addWebDevice, removeDevice } from "../lib/push-devices";
import { webPushKeys } from "../notify/web-push";

/**
 * /push: the devices a person gets notifications on (CHAT.md,
 * Notifications). Their own only: a delegate token can't add or remove them.
 */
export const pushRouter = Router();
pushRouter.use(requireUserId);
pushRouter.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));

// The public key a browser subscribes with; not found until the keys are set.
pushRouter.get("/key", async (_req, res) => {
  const keys = await webPushKeys();
  if (!keys) throw notFound("Desktop notifications");
  res.json({ publicKey: keys.publicKey });
});

pushRouter.post("/devices", async (req, res) => {
  res.status(201).json(await addWebDevice(req.userId, bodyOf<{ subscription?: unknown }>(req.body).subscription));
});

pushRouter.delete("/devices/:deviceId", async (req, res) => {
  await removeDevice(req.userId, req.params.deviceId as string);
  res.status(204).end();
});

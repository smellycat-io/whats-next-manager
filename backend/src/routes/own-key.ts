import { Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { ownKeyView, removeOwnKey, saveOwnKey } from "../lib/own-key";

/**
 * The person's own Anthropic API key (PRICING.md, Pro with your own key):
 * `{ last4 }` only, never the key. Under /settings, so agents acting for
 * the user can't reach it.
 */
export const ownKeyRouter = Router();
ownKeyRouter.use(requireUserId);
ownKeyRouter.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));

ownKeyRouter.get("/", async (req, res) => {
  res.json(await ownKeyView(req.userId));
});

// { key }: checked with Anthropic once, then saved encrypted.
ownKeyRouter.put("/", async (req, res) => {
  res.json(await saveOwnKey(req.userId, bodyOf<{ key?: unknown }>(req.body).key));
});

ownKeyRouter.delete("/", async (req, res) => {
  res.json(await removeOwnKey(req.userId));
});

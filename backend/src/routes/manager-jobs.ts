import { Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { forbidden } from "../http/errors";
import { jobsThisMonth } from "../lib/ai-jobs";

/**
 * The caller's AI jobs this month (PRICING.md, AI jobs): `{ month, used,
 * limit }`. Not for agents acting for the user, who can't use the manager.
 */
export const managerJobsRouter = Router();
managerJobsRouter.use(requireUserId);

managerJobsRouter.get("/", async (req, res) => {
  if (isDelegated(req)) throw forbidden();
  res.json(await jobsThisMonth(req.userId));
});

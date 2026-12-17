import { Router } from "express";
import { requireUserId } from "../auth/current-user";
import { deleteAccount, exportAccount } from "../lib/account";

/** The person's own data, to download or delete (SECURITY.md, Your data). Delegates can't reach it (auth/delegation.ts). */
export const accountRouter = Router();
accountRouter.use(requireUserId);

accountRouter.get("/export", async (req, res) => {
  res.setHeader("Content-Disposition", 'attachment; filename="whats-next-export.json"');
  res.json(await exportAccount(req.userId));
});

accountRouter.delete("/", async (req, res) => {
  await deleteAccount(req.userId);
  res.status(204).end();
});

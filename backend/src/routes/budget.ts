import { Router } from "express";
import type { BudgetLineInput } from "life-dashboard-shared-types";
import { isDelegated } from "../auth/delegation";
import { forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { addBudgetLine, budgetLines, deleteBudgetLine, programBudget, spaceBudget, updateBudgetLine } from "../lib/budget";
import type { SpaceOf } from "../lib/spaces";

/**
 * A space's budget (BUDGETS.md). Viewers read it and its totals; members
 * and owners change its lines, a program's included. Agents acting for
 * someone can't reach money (AGENT-WORKERS.md), though they read Areas
 * and projects.
 */
export function budgetRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  router.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));

  // The dashboard's budget: the space's, or with ?program=<rowId> one program's.
  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "budget:view");
    const program = typeof req.query.program === "string" ? req.query.program : undefined;
    res.json(program ? await programBudget(space, program) : await spaceBudget(space, req.userId));
  });

  router.get("/lines", async (req, res) => {
    const { space } = await spaceOf(req, "budget:view");
    res.json(await budgetLines(space));
  });

  router.post("/lines", async (req, res) => {
    const { space } = await spaceOf(req, "budget:edit");
    res.status(201).json(await addBudgetLine(space, req.userId, bodyOf<BudgetLineInput>(req.body)));
  });

  router.put("/lines/:lineId", async (req, res) => {
    const { space } = await spaceOf(req, "budget:edit");
    res.json(await updateBudgetLine(space, req.userId, req.params.lineId as string, bodyOf<BudgetLineInput>(req.body)));
  });

  router.delete("/lines/:lineId", async (req, res) => {
    const { space } = await spaceOf(req, "budget:edit");
    await deleteBudgetLine(space, req.params.lineId as string);
    res.status(204).send();
  });

  return router;
}

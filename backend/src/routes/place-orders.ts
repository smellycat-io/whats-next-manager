import { Request, Router } from "express";
import type { PlaceOrders } from "life-dashboard-shared-types";
import { requireRole } from "../auth/project-access";
import { queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { projectScope } from "../lib/scopes";

/**
 * A Workspace Project's shared task orders (LIST.md, Order): one order per
 * place its team sees, `PLACE_ORDER#<place>` in the Project's partition,
 * where the place is a sprint, a sprint's backlog, a quarter's backlog or
 * the Backlog. Everyone on the Project sees them; a move (`POST
 * …/tasks/:id/move`) changes them.
 */
export const placeOrdersRouter = Router({ mergeParams: true });

const projectOf = (req: Request) => projectScope((req.params as { projectId: string }).projectId);

placeOrdersRouter.get("/", async (req, res) => {
  const scope = projectOf(req);
  await requireRole(req, scope, "tasks:view");
  const items = await queryByPk(scope.pk, sortKeys.placeOrder.prefix);
  const orders: PlaceOrders = Object.fromEntries(items.map((item) => [sortKeys.placeOrder.idOf(item), (item.taskIds as string[] | undefined) ?? []]));
  res.json(orders);
});

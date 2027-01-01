import { Request, Router } from "express";
import { isPlaceOn, parsePlace } from "life-dashboard-task-rules";
import type { PlaceOrders } from "life-dashboard-shared-types";
import { requireRole } from "../auth/project-access";
import { projectPk, queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { MAX_ORDERED_IDS, bodyOf, idListOf } from "../http/request-body";
import { changeSavedOrder } from "../lib/saved-order";
import { projectScope } from "../lib/scopes";
import { placeDaysOf } from "../lib/task-places";

/**
 * A Workspace Project's shared task orders (LIST.md, Order): one order per
 * place its team sees, `PLACE_ORDER#<place>` in the Project's partition,
 * where the place is a sprint, a sprint's backlog, a quarter's backlog or
 * the Backlog. Everyone on the Project sees them; whoever can edit its
 * tasks reorders them.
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

// { taskIds }: the place's tasks in their shared order. Saved only over the order as it was read,
// and tried again otherwise; ids put in since the person's copy was loaded keep their spot after these.
placeOrdersRouter.put("/:place", async (req, res) => {
  const scope = projectOf(req);
  await requireRole(req, scope, "tasks:edit");
  const days = await placeDaysOf(scope.id);
  if (!days) throw notFound("Workspace Project");
  const place = parsePlace(req.params.place);
  if (!place || place.kind === "questions" || !isPlaceOn(days.anchor, place)) throw badRequest("place must be sprint:, sprint-backlog: or quarter: with its first day, or backlog");
  const ordered = idListOf(bodyOf<{ taskIds?: unknown }>(req.body).taskIds, "taskIds must be a list of task ids", { max: MAX_ORDERED_IDS });
  const saved = await changeSavedOrder({ pk: projectPk(scope.id), sk: sortKeys.placeOrder.for(req.params.place) }, "taskIds", (current) => [...ordered, ...current.filter((id) => !ordered.includes(id))].slice(0, MAX_ORDERED_IDS), { type: "PLACE_ORDER" });
  res.json({ place: req.params.place, taskIds: saved!.taskIds });
});

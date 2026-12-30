import { Router } from "express";
import type { TaskOrders } from "life-dashboard-shared-types";
import { requireUserId } from "../auth/current-user";
import { putItem, queryByPk, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";

/**
 * Each person's own order for their lists (ARCHITECTURE.md, Reordering by
 * hand): one item per list in their own partition, so reordering never
 * changes what a teammate sees. The list key is the app's filter key
 * ("all", "project/<id>", …); the order is task ids, top first.
 */
export const taskOrdersRouter = Router();
taskOrdersRouter.use(requireUserId);

/** No list holds more tasks than this; keeps an order well inside one item. */
const MAX_ORDERED = 5000;
const MAX_KEY = 200;

taskOrdersRouter.get("/", async (req, res) => {
  const items = await queryByPk(userPk(req.userId), sortKeys.taskOrder.prefix);
  const orders: TaskOrders = Object.fromEntries(items.map((item) => [sortKeys.taskOrder.idOf(item), (item.taskIds as string[] | undefined) ?? []]));
  res.json(orders);
});

taskOrdersRouter.put("/:listKey", async (req, res) => {
  const { listKey } = req.params;
  const taskIds = (req.body as { taskIds?: unknown } | undefined)?.taskIds;
  if (!listKey || listKey.length > MAX_KEY) throw badRequest("That list can't be ordered");
  if (!Array.isArray(taskIds) || taskIds.some((id) => typeof id !== "string") || taskIds.length > MAX_ORDERED) throw badRequest("taskIds must be a list of task ids");
  const unique = [...new Set(taskIds as string[])];
  await putItem({ pk: userPk(req.userId), sk: sortKeys.taskOrder.for(listKey), type: "TASK_ORDER", taskIds: unique, updatedAt: new Date().toISOString() });
  res.json({ listKey, taskIds: unique });
});

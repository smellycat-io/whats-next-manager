import { Router } from "express";
import { TableItem, queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { addTaskUpdate, taskUpdatesPrefix } from "../lib/tasks";

/**
 * A task's progress log (TASK_UPDATE items) — see AGENT-WORKERS.md.
 * Mounted inside the task routes, so the caller is authenticated and
 * req.taskPk is set.
 */
export const taskUpdatesRouter = Router();

const TASK_UPDATE_KINDS = ["progress", "result", "error"] as const;

interface TaskUpdateFields {
  kind: (typeof TASK_UPDATE_KINDS)[number];
  text: string;
}

function toTaskUpdate(item: TableItem) {
  return {
    id: sortKeys.taskUpdate.idOf(item),
    taskId: item.taskId,
    kind: item.kind,
    text: item.text,
    actorUserId: item.actorUserId,
    createdAt: item.createdAt,
    ...(typeof item.driveItemId === "string" && { driveItemId: item.driveItemId }),
  };
}

taskUpdatesRouter.get("/:id/updates", async (req, res) => {
  const items = await queryByPk(req.taskPk, taskUpdatesPrefix(req.params.id));
  res.json(items.map(toTaskUpdate));
});

taskUpdatesRouter.post("/:id/updates", async (req, res) => {
  const { kind, text } = bodyOf<TaskUpdateFields>(req.body);
  if (!kind || !text) throw badRequest("kind and text are required");
  assertOneOf(kind, TASK_UPDATE_KINDS, "kind");

  const item = await addTaskUpdate(req.taskPk, req.params.id as string, { kind, text, actorUserId: req.actorUserId });
  res.status(201).json(toTaskUpdate(item));
});

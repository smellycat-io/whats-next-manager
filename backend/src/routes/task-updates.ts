import { Request, Router } from "express";
import { TableItem, queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { addTaskComment, deleteTaskComment, editTaskComment } from "../lib/task-comments";
import { addTaskUpdate, taskUpdatesPrefix } from "../lib/tasks";

/**
 * A task's progress log (TASK_UPDATE items) — see AGENT-WORKERS.md — and
 * its comments, which are in the log too (COLLABORATION.md, Task comments). Mounted
 * inside the task routes, so the caller is authenticated and req.taskPk
 * is set; commenting needs only the tasks' view (task-partition.ts).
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
    ...(Array.isArray(item.mentions) && { mentions: item.mentions }),
    ...(typeof item.editedAt === "string" && { editedAt: item.editedAt }),
  };
}

const commentTarget = (req: Request) => ({ pk: req.taskPk, sharedProjectId: req.sharedProjectId, actorUserId: req.actorUserId });

taskUpdatesRouter.post("/:id/comments", async (req, res) => {
  res.status(201).json(toTaskUpdate(await addTaskComment(commentTarget(req), req.params.id, (req.body ?? {}).text)));
});

taskUpdatesRouter.put("/:id/comments/:commentId", async (req, res) => {
  res.json(toTaskUpdate(await editTaskComment(commentTarget(req), req.params.id, req.params.commentId, (req.body ?? {}).text)));
});

taskUpdatesRouter.delete("/:id/comments/:commentId", async (req, res) => {
  await deleteTaskComment(commentTarget(req), req.params.id, req.params.commentId);
  res.status(204).send();
});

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

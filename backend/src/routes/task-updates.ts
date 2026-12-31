import { Request, Router } from "express";
import type { TaskChange } from "life-dashboard-shared-types";
import { taskTargetOf } from "../auth/task-partition";
import { TableItem, getItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import { assertOneOf, bodyOf } from "../http/request-body";
import { addTaskComment, deleteTaskComment, editTaskComment } from "../lib/task-comments";
import { type StoredAction, shownAction } from "../lib/chats";
import { choiceOf } from "../manager/approvals";
import { decideCommentReport, undoCommentAction } from "../manager/task-comment-answers";
import { addTaskUpdate, taskUpdatesPrefix } from "../lib/tasks";
import { updateTask } from "../lib/task-update";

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
    ...(item.report ? { report: shownReport(item.report as { actions: StoredAction[]; askedBy: string }) } : {}),
    ...(item.change ? { change: item.change as TaskChange } : {}),
  };
}

/** What the manager suggested or did from a comment, as the apps show it (without its stored tool calls). */
function shownReport(report: { actions: StoredAction[]; askedBy: string }) {
  return { actions: report.actions.map(shownAction), askedBy: report.askedBy };
}

const commentTarget = (req: Request) => ({ pk: req.taskPk, sharedProjectId: req.sharedProjectId, actorUserId: req.actorUserId });

taskUpdatesRouter.post("/:id/comments", async (req, res) => {
  res.status(201).json(toTaskUpdate(await addTaskComment(commentTarget(req), req.params.id, (req.body ?? {}).text)));
});

taskUpdatesRouter.put("/:id/comments/:commentId", async (req, res) => {
  res.json(toTaskUpdate(await editTaskComment(commentTarget(req), req.params.id, req.params.commentId, (req.body ?? {}).text)));
});

// Do it and Skip on the manager's suggestions in a comment, { index } or { all: true }; Undo on one it made, { index }.
for (const decision of ["approve", "decline"] as const) {
  taskUpdatesRouter.post(`/:id/comments/:commentId/${decision}`, async (req, res) => {
    const choice = choiceOf(req.body ?? {});
    if (!choice) throw badRequest("Say which change: index, or all");
    res.json(toTaskUpdate(await decideCommentReport(commentTarget(req), req.params.id, req.params.commentId, req.userId, choice, decision === "approve")));
  });
}

taskUpdatesRouter.post("/:id/comments/:commentId/undo", async (req, res) => {
  const { index } = req.body ?? {};
  if (typeof index !== "number") throw badRequest("index is required");
  res.json(toTaskUpdate(await undoCommentAction(commentTarget(req), req.params.id, req.params.commentId, req.userId, index)));
});

taskUpdatesRouter.delete("/:id/comments/:commentId", async (req, res) => {
  await deleteTaskComment(commentTarget(req), req.params.id, req.params.commentId);
  res.status(204).send();
});

// Undo on a change the log noted (EPICS.md, Task log): only while the task still has what the change gave it.
taskUpdatesRouter.post("/:id/updates/:updateId/undo", async (req, res) => {
  const { id, updateId } = req.params;
  const entry = await getItem(req.taskPk, sortKeys.taskUpdate.for(updateId));
  const change = entry?.change as TaskChange | undefined;
  if (!entry || entry.taskId !== id || !change) throw notFound("Change");
  if (change.undone) throw conflict("That's undone already");
  const task = await getItem(req.taskPk, sortKeys.task.for(id));
  if (!task) throw notFound("Task");
  if (((task[change.field] as string | undefined) ?? null) !== change.after) throw conflict("It's changed since; change it by hand instead");
  await updateTask(taskTargetOf(req), id, { [change.field]: change.before });
  res.json(toTaskUpdate((await updateItem(entry.pk, entry.sk, { change: { ...change, undone: true } }))!));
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

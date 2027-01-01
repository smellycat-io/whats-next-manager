import { Router } from "express";
import { refuseConvertedTask } from "../lib/task-items";
import { getItem, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { HttpError, badRequest, conflict, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { notReadyReason, toTask } from "../lib/tasks";

/**
 * Claiming and heartbeats for agent workers — see AGENT-WORKERS.md.
 * Mounted inside the task routes, so the caller is authenticated and
 * req.taskPk is set.
 */
export const taskQueueRouter = Router();
taskQueueRouter.param("id", refuseConvertedTask);

interface WorkerFields {
  workerId: string;
}

function requireWorkerId(body: unknown): string {
  const { workerId } = bodyOf<WorkerFields>(body);
  if (!workerId) throw badRequest("workerId is required");
  return workerId;
}

/** Why a conditional task update didn't apply: no such task, or its state changed. */
async function notFoundOrConflict(pk: string, sk: string, conflictMessage: string): Promise<HttpError> {
  return (await getItem(pk, sk)) ? conflict(conflictMessage) : notFound("Task");
}

// Only succeeds while the task is still queued, so two workers can't take
// the same task, and once its start date has come and its blockers are done.
taskQueueRouter.post("/:id/claim", async (req, res) => {
  const workerId = requireWorkerId(req.body);
  const pk = req.taskPk;
  const sk = sortKeys.task.for(req.params.id);
  const now = new Date().toISOString();

  const task = await getItem(pk, sk);
  if (!task) throw notFound("Task");
  const notReady = await notReadyReason(pk, task, now.slice(0, 10));
  if (notReady) throw conflict(notReady);

  const claimed = await updateItem(
    pk,
    sk,
    {
      agentState: "claimed",
      agentClaimedBy: workerId,
      agentClaimedAt: now,
      agentHeartbeatAt: now,
      updatedAt: now,
    },
    { agentState: "queued" },
  );
  if (!claimed) throw await notFoundOrConflict(pk, sk, "Task is not queued");
  res.json(toTask(claimed));
});

// Only the worker holding the claim can extend it. The dispatcher requeues
// tasks whose heartbeat goes stale.
taskQueueRouter.post("/:id/heartbeat", async (req, res) => {
  const workerId = requireWorkerId(req.body);
  const pk = req.taskPk;
  const sk = sortKeys.task.for(req.params.id);
  const now = new Date().toISOString();

  const updated = await updateItem(
    pk,
    sk,
    { agentHeartbeatAt: now, updatedAt: now },
    { agentClaimedBy: workerId },
  );
  if (!updated) throw await notFoundOrConflict(pk, sk, "Task is not claimed by this worker");
  res.json(toTask(updated));
});

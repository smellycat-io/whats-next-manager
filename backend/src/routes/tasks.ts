import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { usePersonalTasks, useSharedProjectTasks } from "../auth/task-partition";
import { TableItem, deleteItem, getItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { notFound } from "../http/errors";
import { assertIsoDate, bodyOf, pickDefinedFields } from "../http/request-body";
import { sharedTasksFor } from "../lib/my-tasks";
import { assertAtMostOneWorkArea } from "../lib/areas";
import { assertValidFilingReason, listFilingLessons, recordFilingLesson, verdictOf } from "../lib/filing-lessons";
import { TaskFields, normalizeSubtasks, taskUpdatesPrefix, toTask, validBlockers } from "../lib/tasks";
import { TaskTarget, assertFitsTarget, assertValidTaskFields, createTask } from "../lib/task-create";
import { taskQueueRouter } from "./task-queue";
import { taskUpdatesRouter } from "./task-updates";

/** Where the request's tasks live, and who's asking. */
function taskTargetOf(req: Request): TaskTarget {
  return { pk: req.taskPk, sharedProjectId: req.sharedProjectId, userId: req.userId, actorUserId: req.actorUserId };
}

const UPDATABLE_FIELDS = [
  "name",
  "description",
  "deadline",
  "startDate",
  "blockedByTaskIds",
  "projectId",
  "areaIds",
  "priorityLevelId",
  "importance",
  "status",
  "completed",
  "subtasks",
  "assignedToUserId",
  "agentState",
  "filingReason",
] as const satisfies readonly (keyof TaskFields)[];

interface TaskListFilters {
  status?: string;
  agentState?: string;
  updatedSince?: string;
}

/**
 * Filters applied in the Lambda over the user's task items — cheap at
 * personal scale, and avoids adding an index (see AGENT-WORKERS.md).
 */
function matchesFilters(item: TableItem, filters: TaskListFilters): boolean {
  return (
    (filters.status === undefined || item.status === filters.status) &&
    (filters.agentState === undefined || item.agentState === filters.agentState) &&
    (filters.updatedSince === undefined ||
      (typeof item.updatedAt === "string" && item.updatedAt > filters.updatedSince))
  );
}

/**
 * The task handlers, run against `req.taskPk`. Mounted behind middleware
 * that authenticates the caller and sets the partition.
 */
const taskRoutes = Router();
taskRoutes.use(taskUpdatesRouter);

/**
 * /tasks: the caller's own tasks. Only these are queued for agent workers,
 * whose delegated access stops at the user's own data.
 */
export const tasksRouter = Router();
tasksRouter.use(requireUserId);

// The shared tasks that reach the caller across their Projects, for "My
// tasks" and their personal views (COLLABORATION.md). `today` is the
// caller's local date, which sets the sprint window; it defaults to UTC's.
tasksRouter.get("/mine", async (req, res) => {
  const { today } = req.query as { today?: string };
  assertIsoDate(today, "today");
  const tasks = isDelegated(req) ? [] : await sharedTasksFor(req.userId, today ?? new Date().toISOString().slice(0, 10));
  res.json(tasks.map(toTask));
});

tasksRouter.use(usePersonalTasks, taskQueueRouter);

// What the dispatcher has learned from the user's filing answers and moves.
tasksRouter.get("/filing-lessons", async (req, res) => {
  res.json(await listFilingLessons(req.taskPk));
});

tasksRouter.use(taskRoutes);

/** /projects/:projectId/tasks, mounted inside projectsRouter after requireUserId. */
export const sharedProjectTasksRouter = Router({ mergeParams: true });
sharedProjectTasksRouter.use(useSharedProjectTasks, taskRoutes);

taskRoutes.get("/", async (req, res) => {
  const filters = req.query as TaskListFilters;
  const items = await queryByPk(req.taskPk, sortKeys.task.prefix);
  res.json(items.filter((item) => matchesFilters(item, filters)).map(toTask));
});

taskRoutes.post("/", async (req, res) => {
  res.status(201).json(toTask(await createTask(taskTargetOf(req), bodyOf<TaskFields>(req.body))));
});

taskRoutes.put("/:id", async (req, res) => {
  const body = bodyOf<TaskFields>(req.body);
  assertValidTaskFields(body);
  assertValidFilingReason(body.filingReason, isDelegated(req));
  await assertFitsTarget(taskTargetOf(req), body);
  const updates = pickDefinedFields(body, UPDATABLE_FIELDS);
  if (body.subtasks !== undefined) updates.subtasks = normalizeSubtasks(body.subtasks);
  if (body.blockedByTaskIds !== undefined) {
    updates.blockedByTaskIds = await validBlockers(req.taskPk, req.params.id, body.blockedByTaskIds);
  }
  if (updates.areaIds) await assertAtMostOneWorkArea(req.userId, updates.areaIds as string[]);

  // Requeueing (e.g. after a stale heartbeat) releases the old claim.
  if (body.agentState === "queued") {
    Object.assign(updates, { agentClaimedBy: null, agentClaimedAt: null, agentHeartbeatAt: null });
  }
  updates.updatedAt = new Date().toISOString();

  const sk = sortKeys.task.for(req.params.id);
  // The user's own answers and moves teach the dispatcher, which files only their own tasks.
  const learns = !isDelegated(req) && !req.sharedProjectId && (body.projectId !== undefined || body.areaIds !== undefined || body.filingReason !== undefined);
  const before = learns ? await getItem(req.taskPk, sk) : undefined;
  const verdict = before ? verdictOf(before, body) : null;
  if (verdict) updates.filingReason = null;

  const updated = await updateItem(req.taskPk, sk, updates);
  if (!updated) throw notFound("Task");
  if (verdict) await recordFilingLesson(req.taskPk, req.params.id, updated, verdict);
  res.json(toTask(updated));
});

// Deletes the task's progress log with it, so no TASK_UPDATE items are
// left behind for a task that no longer exists.
taskRoutes.delete("/:id", async (req, res) => {
  const pk = req.taskPk;
  const deleted = await deleteItem(pk, sortKeys.task.for(req.params.id));
  if (!deleted) throw notFound("Task");

  const updates = await queryByPk(pk, taskUpdatesPrefix(req.params.id));
  await Promise.all(updates.map((update) => deleteItem(pk, update.sk)));
  res.status(204).send();
});

import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { usePersonalTasks, useSharedProjectTasks } from "../auth/task-partition";
import { TableItem, getItem, queryByPk, updateItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { notFound } from "../http/errors";
import { assertIsoDate, bodyOf, pickDefinedFields } from "../http/request-body";
import { sharedTasksFor } from "../lib/my-tasks";
import { assertAtMostOneWorkArea, hiddenByArchive } from "../lib/areas";
import { assertValidFilingReason, listFilingLessons, recordFilingLesson, verdictOf } from "../lib/filing-lessons";
import { TaskFields, deleteTask, normalizeSubtasks, toTask, validBlockers, withoutHiddenCosts } from "../lib/tasks";
import { TaskTarget, assertFitsTarget, assertValidProgram, assertValidTaskFields, createTask } from "../lib/task-create";
import { assertValidDesk } from "../lib/desks";
import { taskQueueRouter } from "./task-queue";
import { taskUpdatesRouter } from "./task-updates";
import { askForImportanceGuess } from "../manager/reply-function";

/** Shows a task as the caller may see it: without costs if their role can't see the budget. */
const shownTo = (req: Request) => (item: TableItem) => toTask(withoutHiddenCosts(item, req.taskRole));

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
  "estimatedCost",
  "actualCost",
  "programId",
  "deskId",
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
  // A person's own tasks filed only under archived Areas are hidden with them.
  const hidden = req.taskPk === userPk(req.userId) ? await hiddenByArchive(req.userId) : () => false;
  res.json(items.filter((item) => !hidden(item) && matchesFilters(item, filters)).map(shownTo(req)));
});

taskRoutes.post("/", async (req, res) => {
  const task = await createTask(taskTargetOf(req), bodyOf<TaskFields>(req.body));
  // No importance given: the manager's reply function guesses one in the background.
  if (task.importance === undefined && !task.completed) await askForImportanceGuess(task.pk, task.sk);
  res.status(201).json(shownTo(req)(task));
});

taskRoutes.put("/:id", async (req, res) => {
  const body = bodyOf<TaskFields>(req.body);
  assertValidTaskFields(body);
  assertValidFilingReason(body.filingReason, isDelegated(req));
  await assertFitsTarget(taskTargetOf(req), body);
  const updates = pickDefinedFields(body, UPDATABLE_FIELDS);
  if (body.subtasks !== undefined) updates.subtasks = normalizeSubtasks(body.subtasks);
  // Kept only while true; an estimate answers the question.
  if (body.costUnknown !== undefined) updates.costUnknown = body.costUnknown ? true : null;
  if (typeof body.estimatedCost === "number" && !body.costUnknown) updates.costUnknown = null;
  if (body.blockedByTaskIds !== undefined) {
    updates.blockedByTaskIds = await validBlockers(req.taskPk, req.params.id, body.blockedByTaskIds);
  }
  if (updates.areaIds) await assertAtMostOneWorkArea(req.userId, updates.areaIds as string[]);
  const sk = sortKeys.task.for(req.params.id);
  if (body.programId || body.deskId || body.projectId !== undefined) {
    const current = await getItem(req.taskPk, sk);
    const projectId = req.sharedProjectId ?? (body.projectId !== undefined ? body.projectId : current?.projectId);
    await assertValidProgram(taskTargetOf(req), body.programId, projectId);
    await assertValidDesk(taskTargetOf(req), body.deskId, projectId);
    // A program and a desk belong to one project, so moving the task to another leaves them.
    const moved = projectId !== current?.projectId;
    if (moved && body.programId === undefined && current?.programId) updates.programId = null;
    if (moved && body.deskId === undefined && current?.deskId) updates.deskId = null;
  }

  // Requeueing (e.g. after a stale heartbeat) releases the old claim.
  if (body.agentState === "queued") {
    Object.assign(updates, { agentClaimedBy: null, agentClaimedAt: null, agentHeartbeatAt: null });
  }
  updates.updatedAt = new Date().toISOString();
  // When it was finished: set as it's marked done (not again while it stays done), cleared as it reopens.
  if (body.completed === false) updates.completedAt = null;
  if (body.completed === true && !(await getItem(req.taskPk, sk))?.completed) updates.completedAt = updates.updatedAt;

  // The user's own answers and moves teach the dispatcher, which files only their own tasks.
  const learns = !isDelegated(req) && !req.sharedProjectId && (body.projectId !== undefined || body.areaIds !== undefined || body.filingReason !== undefined);
  const before = learns ? await getItem(req.taskPk, sk) : undefined;
  const verdict = before ? verdictOf(before, body) : null;
  if (verdict) updates.filingReason = null;

  const updated = await updateItem(req.taskPk, sk, updates);
  if (!updated) throw notFound("Task");
  if (verdict) await recordFilingLesson(req.taskPk, req.params.id, updated, verdict);
  res.json(shownTo(req)(updated));
});

// Deletes the task's progress log with it, so no TASK_UPDATE items are
// left behind for a task that no longer exists.
taskRoutes.delete("/:id", async (req, res) => {
  await deleteTask(req.taskPk, req.params.id);
  res.status(204).send();
});

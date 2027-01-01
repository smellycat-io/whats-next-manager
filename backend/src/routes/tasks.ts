import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { taskTargetOf, usePersonalTasks, useSharedProjectTasks } from "../auth/task-partition";
import { TableItem, userPk } from "../db/client";
import { callerDay } from "../http/local-day";
import { bodyOf } from "../http/request-body";
import { sharedTasksFor } from "../lib/my-tasks";
import { hiddenByArchive } from "../lib/areas";
import { assertValidFilingReason, listFilingLessons } from "../lib/filing-lessons";
import { TaskFields, deleteTask, toTask, withoutHiddenCosts } from "../lib/tasks";
import { createTask } from "../lib/task-create";
import { withPlaces } from "../lib/task-places";
import { updateTask } from "../lib/task-update";
import { moveTask } from "../lib/task-moves";
import type { MoveTaskInput, MovedTask, Task } from "life-dashboard-shared-types";
import { taskQueueRouter } from "./task-queue";
import { taskUpdatesRouter } from "./task-updates";
import { askForImportanceGuess } from "../manager/reply-function";
import { queryTasks, refuseConvertedTask } from "../lib/task-items";

/** Shows tasks as the caller may see them: as they read on their day (LIST.md), without costs if their role can't see the budget. */
const shownTo = (req: Request) => (item: TableItem) => toTask(withoutHiddenCosts(item, req.taskRole));
const placedFor = async (req: Request, item: TableItem) => shownTo(req)((await withPlaces([item]))[0]);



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
taskRoutes.param("id", refuseConvertedTask);
taskRoutes.use(taskUpdatesRouter);

/**
 * /tasks: the caller's own tasks. Only these are queued for agent workers,
 * whose delegated access stops at the user's own data.
 */
export const tasksRouter = Router();
tasksRouter.use(requireUserId);

// The shared tasks that reach the caller across their Projects, for "My
// tasks" and their personal views (COLLABORATION.md). The caller's own
// day (http/local-day.ts) sets the sprint window.
tasksRouter.get("/mine", async (req, res) => {
  const tasks = isDelegated(req) ? [] : await sharedTasksFor(req.userId, callerDay());
  res.json((await withPlaces(tasks)).map(toTask));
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
  const items = await queryTasks(req.taskPk);
  // A person's own tasks filed only under archived Areas are hidden with them.
  const hidden = req.taskPk === userPk(req.userId) ? await hiddenByArchive(req.userId) : () => false;
  const shown = (await withPlaces(items)).filter((item) => !hidden(item) && matchesFilters(item, filters));
  res.json(shown.map(shownTo(req)));
});

taskRoutes.post("/", async (req, res) => {
  const task = await createTask(taskTargetOf(req), bodyOf<TaskFields>(req.body));
  // No importance given: the manager's reply function guesses one in the background.
  if (task.importance === undefined && !task.completed) await askForImportanceGuess(task.pk, task.sk);
  res.status(201).json(await placedFor(req, task));
});

taskRoutes.put("/:id", async (req, res) => {
  const body = bodyOf<TaskFields>(req.body);
  assertValidFilingReason(body.filingReason, isDelegated(req));
  // The user's own answers and moves teach the dispatcher, which files only their own tasks.
  const updated = await updateTask(taskTargetOf(req), req.params.id, body, { teachesFiling: !isDelegated(req), logsChanges: true });
  res.json(await placedFor(req, updated));
});

// A Workspace Project's task to another place or spot (LIST.md, Moving a task): { place, spot, deadline?, undoStatus? }.
taskRoutes.post("/:id/move", async (req, res) => {
  const { item, order } = await moveTask(taskTargetOf(req), req.params.id, bodyOf<MoveTaskInput>(req.body));
  const moved: MovedTask = { task: shownTo(req)(item) as Task, order };
  res.json(moved);
});

// Deletes the task's progress log with it, so no TASK_UPDATE items are
// left behind for a task that no longer exists.
taskRoutes.delete("/:id", async (req, res) => {
  await deleteTask(req.taskPk, req.params.id);
  res.status(204).send();
});

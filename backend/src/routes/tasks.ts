import { Request, Router } from "express";
import { randomUUID } from "crypto";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { usePersonalTasks, useSharedProjectTasks } from "../auth/task-partition";
import {
  TableItem,
  deleteItem,
  getItem,
  putItem,
  queryByPk,
  updateItem,
  userPk,
} from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertIsoDate, assertOneOf, bodyOf, pickDefinedFields } from "../http/request-body";
import { sharedTasksFor } from "../lib/my-tasks";
import { assertAtMostOneWorkArea } from "../lib/areas";
import { resolveHighestUrgencyPriorityLevelId } from "../lib/priority-resolution";
import { canBeAssigned, projectRole } from "../lib/project-roles";
import {
  AGENT_STATES,
  TASK_SOURCES,
  TASK_STATUSES,
  TaskFields,
  assertValidImportance,
  defaultStatusFor,
  normalizeSubtasks,
  taskUpdatesPrefix,
  toTask,
  validBlockers,
} from "../lib/tasks";
import { taskQueueRouter } from "./task-queue";
import { taskUpdatesRouter } from "./task-updates";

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
] as const satisfies readonly (keyof TaskFields)[];

const CLAIM_ONLY_MESSAGE = "agentState claimed is set by POST /tasks/:id/claim";

/** Validates the enum fields a create or update may carry. */
function assertValidTaskFields(body: Partial<TaskFields>): void {
  assertOneOf(body.status, TASK_STATUSES, "status");
  assertOneOf(body.agentState, AGENT_STATES, "agentState");
  assertOneOf(body.source, TASK_SOURCES, "source");
  // null clears a date or importance on update.
  assertIsoDate(body.deadline ?? undefined, "deadline");
  assertIsoDate(body.startDate ?? undefined, "startDate");
  assertValidImportance(body.importance);
  if (body.agentState === "claimed") throw badRequest(CLAIM_ONLY_MESSAGE);
}

const LADDER_FIELDS = ["priorityLevelId", "areaIds"] as const;

/**
 * Shared Project tasks stay in their Project, carry no ladder fields, and
 * can be assigned to its owners and members. Personal tasks have no
 * assignee (COLLABORATION.md).
 */
async function assertFitsPartition(req: Request, body: Partial<TaskFields>): Promise<void> {
  const projectId = req.sharedProjectId;
  if (!projectId) {
    if (body.assignedToUserId) throw badRequest("Only tasks in shared Projects can be assigned");
    return;
  }
  if (LADDER_FIELDS.some((field) => body[field] !== undefined)) {
    throw badRequest("Tasks in a shared Project have no Areas or ladder level");
  }
  if (body.projectId !== undefined && body.projectId !== projectId) {
    throw badRequest("A shared Project's tasks can't move to another project");
  }
  if (body.assignedToUserId && !canBeAssigned(await projectRole(projectId, body.assignedToUserId))) {
    throw badRequest("assignedToUserId must be an owner or member of the Project");
  }
}

/**
 * ARCHITECTURE.md's "Default priority resolution": a task's effective
 * Area tags are its own if set, otherwise its project's — then the
 * highest-urgency level among those tags is the default priorityLevelId.
 * Only used at creation time when priorityLevelId is omitted; once set
 * (even by this resolution), it's a manual value a later PUT can
 * override but that a later PUT will never silently recompute.
 */
async function resolveDefaultPriorityLevelId(
  userId: string,
  task: Partial<TaskFields>,
): Promise<string | undefined> {
  let effectiveAreaIds = task.areaIds;
  if ((!effectiveAreaIds || effectiveAreaIds.length === 0) && task.projectId) {
    const project = await getItem(userPk(userId), sortKeys.project.for(task.projectId));
    effectiveAreaIds = (project?.areaIds as string[] | undefined) ?? [];
  }
  return resolveHighestUrgencyPriorityLevelId(userId, effectiveAreaIds ?? []);
}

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

tasksRouter.use(usePersonalTasks, taskQueueRouter, taskRoutes);

/** /projects/:projectId/tasks, mounted inside projectsRouter after requireUserId. */
export const sharedProjectTasksRouter = Router({ mergeParams: true });
sharedProjectTasksRouter.use(useSharedProjectTasks, taskRoutes);

taskRoutes.get("/", async (req, res) => {
  const filters = req.query as TaskListFilters;
  const items = await queryByPk(req.taskPk, sortKeys.task.prefix);
  res.json(items.filter((item) => matchesFilters(item, filters)).map(toTask));
});

taskRoutes.post("/", async (req, res) => {
  const body = bodyOf<TaskFields>(req.body);
  if (!body.name) throw badRequest("name is required");
  assertValidTaskFields(body);
  await assertFitsPartition(req, body);
  const projectId = req.sharedProjectId ?? body.projectId;
  const priorityLevelId = req.sharedProjectId
    ? undefined
    : (body.priorityLevelId ?? (await resolveDefaultPriorityLevelId(req.userId, body)));
  await assertAtMostOneWorkArea(req.userId, body.areaIds ?? []);
  const now = new Date().toISOString();

  const item: TableItem = {
    pk: req.taskPk,
    sk: sortKeys.task.for(randomUUID()),
    type: "TASK",
    projectId,
    name: body.name,
    description: body.description,
    deadline: body.deadline ?? undefined,
    startDate: body.startDate ?? undefined,
    blockedByTaskIds: await validBlockers(req.taskPk, null, body.blockedByTaskIds ?? []),
    priorityLevelId,
    importance: body.importance ?? undefined,
    areaIds: req.sharedProjectId ? undefined : (body.areaIds ?? []),
    status: body.status ?? defaultStatusFor({ ...body, projectId }),
    completed: body.completed ?? false,
    subtasks: normalizeSubtasks(body.subtasks ?? []),
    assignedToUserId: body.assignedToUserId,
    // An agent can't pass its tasks off as the user's own.
    source: isDelegated(req) ? "agent" : body.source,
    agentState: body.agentState,
    createdAt: now,
    updatedAt: now,
    createdBy: req.actorUserId,
  };
  await putItem(item);
  res.status(201).json(toTask(item));
});

taskRoutes.put("/:id", async (req, res) => {
  const body = bodyOf<TaskFields>(req.body);
  assertValidTaskFields(body);
  await assertFitsPartition(req, body);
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

  const updated = await updateItem(req.taskPk, sortKeys.task.for(req.params.id), updates);
  if (!updated) throw notFound("Task");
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

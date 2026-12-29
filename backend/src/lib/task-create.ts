import { randomUUID } from "crypto";
import { TableItem, getItem, putItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { assertIsoDate, assertNonNegativeNumber, assertOneOf } from "../http/request-body";
import { assertAtMostOneWorkArea } from "./areas";
import { assertValidDesk } from "./desks";
import { spaceFrom } from "./spaces";
import { resolveHighestUrgencyPriorityLevelId } from "./priority-resolution";
import { canBeAssigned, projectRole } from "./project-roles";
import {
  AGENT_STATES,
  TASK_SOURCES,
  TASK_STATUSES,
  TaskFields,
  assertValidImportance,
  defaultStatusFor,
  normalizeSubtasks,
  validBlockers,
} from "./tasks";

/** Where a new or changed task lives, and who's adding or changing it. */
export interface TaskTarget {
  /** The partition: the user's own, or a shared Project's. */
  pk: string;
  sharedProjectId?: string;
  /** Whose data it is (their ladder and Areas). */
  userId: string;
  /** Who's acting: the user, or an agent on their behalf. */
  actorUserId: string;
}

const CLAIM_ONLY_MESSAGE = "agentState claimed is set by POST /tasks/:id/claim";

/** Validates the enum fields a create or update may carry. */
export function assertValidTaskFields(body: Partial<TaskFields>): void {
  // A rename can't leave a task without a name.
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) throw badRequest("name can't be blank");
  if (body.description !== undefined && body.description !== null && typeof body.description !== "string") throw badRequest("description must be text");
  assertOneOf(body.status, TASK_STATUSES, "status");
  assertOneOf(body.agentState, AGENT_STATES, "agentState");
  assertOneOf(body.source, TASK_SOURCES, "source");
  // null clears a date or importance on update.
  assertIsoDate(body.deadline ?? undefined, "deadline");
  assertIsoDate(body.startDate ?? undefined, "startDate");
  assertValidImportance(body.importance);
  assertNonNegativeNumber(body.estimatedCost ?? undefined, "estimatedCost");
  assertNonNegativeNumber(body.actualCost ?? undefined, "actualCost");
  if (body.costUnknown !== undefined && body.costUnknown !== null && typeof body.costUnknown !== "boolean") throw badRequest("costUnknown must be true or false");
  if (body.agentState === "claimed") throw badRequest(CLAIM_ONLY_MESSAGE);
}

/** Checks a task's program is a Programs row on its project's tracker (BUDGETS.md). */
export async function assertValidProgram(target: TaskTarget, programId: unknown, projectId: unknown): Promise<void> {
  if (programId === undefined || programId === null) return;
  if (typeof programId !== "string" || typeof projectId !== "string") throw badRequest("A task needs a project to be in one of its programs");
  const space = spaceFrom({ kind: "project", id: projectId, ownerId: target.sharedProjectId ? null : target.userId });
  const row = await getItem(space.pk, space.tracker.for(programId));
  if (row?.tab !== "programs") throw badRequest("programId must be a program on the project's tracker");
}

const LADDER_FIELDS = ["priorityLevelId", "areaIds"] as const;

/**
 * Shared Project tasks stay in their Project, carry no ladder fields, and
 * can be assigned to its owners and members. Personal tasks have no
 * assignee (COLLABORATION.md).
 */
export async function assertFitsTarget(target: TaskTarget, body: Partial<TaskFields>): Promise<void> {
  const projectId = target.sharedProjectId;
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
  // Its project's Area and its own Area tags, which add to it (AREAS.md, Tasks).
  const project = task.projectId ? await getItem(userPk(userId), sortKeys.project.for(task.projectId)) : undefined;
  const effectiveAreaIds = [...new Set([...((project?.areaIds as string[] | undefined) ?? []), ...(task.areaIds ?? [])])];
  return resolveHighestUrgencyPriorityLevelId(userId, effectiveAreaIds);
}

/**
 * Adds a task: from the app, from an agent acting for the user, or from a
 * confirmed AI manager proposal (AI-MANAGER.md).
 */
export async function createTask(target: TaskTarget, body: Partial<TaskFields>): Promise<TableItem> {
  if (!body.name) throw badRequest("name is required");
  assertValidTaskFields(body);
  await assertFitsTarget(target, body);
  const projectId = target.sharedProjectId ?? body.projectId;
  await assertValidProgram(target, body.programId, projectId);
  await assertValidDesk(target, body.deskId, projectId);
  const priorityLevelId = target.sharedProjectId
    ? undefined
    : (body.priorityLevelId ?? (await resolveDefaultPriorityLevelId(target.userId, body)));
  await assertAtMostOneWorkArea(target.userId, body.areaIds ?? []);
  const now = new Date().toISOString();

  const item: TableItem = {
    pk: target.pk,
    sk: sortKeys.task.for(randomUUID()),
    type: "TASK",
    projectId,
    name: body.name,
    description: body.description,
    deadline: body.deadline ?? undefined,
    startDate: body.startDate ?? undefined,
    blockedByTaskIds: await validBlockers(target.pk, null, body.blockedByTaskIds ?? []),
    priorityLevelId,
    importance: body.importance ?? undefined,
    areaIds: target.sharedProjectId ? undefined : (body.areaIds ?? []),
    status: body.status ?? defaultStatusFor({ ...body, projectId }),
    completed: body.completed ?? false,
    subtasks: normalizeSubtasks(body.subtasks ?? []),
    assignedToUserId: body.assignedToUserId,
    // An agent can't pass its tasks off as the user's own.
    source: target.actorUserId !== target.userId ? "agent" : body.source,
    agentState: body.agentState,
    estimatedCost: body.estimatedCost ?? undefined,
    actualCost: body.actualCost ?? undefined,
    costUnknown: body.costUnknown && typeof body.estimatedCost !== "number" ? true : undefined,
    programId: body.programId ?? undefined,
    deskId: body.deskId ?? undefined,
    createdAt: now,
    updatedAt: now,
    createdBy: target.actorUserId,
  };
  await putItem(item);
  return item;
}

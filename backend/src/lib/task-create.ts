import { randomUUID } from "crypto";
import { TableItem, getItem, putItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { assertIsoDate, assertNonNegativeNumber, assertOneOf } from "../http/request-body";
import { assertAtMostOneWorkArea } from "./areas";
import { assertValidDesk } from "./desks";
import { assertValidEpic, moveBetweenEpics, workspaceOfProject } from "./epics";
import { spaceFrom } from "./spaces";
import { placeOfNewTask } from "./task-places";
import { resolveHighestUrgencyPriorityLevelId } from "./priority-resolution";
import { assertTaskPeople } from "./task-people";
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
  assertIsoDate(body.reviewedFor ?? undefined, "reviewedFor");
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
 * have a Lead and people Involved from the Project (lib/task-people.ts).
 * Personal tasks have neither (COLLABORATION.md). `current` is the task as
 * it is, for an update.
 */
export async function assertFitsTarget(target: TaskTarget, body: Partial<TaskFields>, current?: TableItem): Promise<void> {
  const projectId = target.sharedProjectId;
  await assertTaskPeople(projectId, body, current);
  if (!projectId) return;
  if (LADDER_FIELDS.some((field) => body[field] !== undefined)) {
    throw badRequest("Tasks in a shared Project have no Areas or ladder level");
  }
  if (body.projectId !== undefined && body.projectId !== projectId) {
    throw badRequest("A shared Project's tasks can't move to another project");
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

/** A new task's item as stored, from checked fields, before it gets its place. */
export function taskItemOf(
  target: TaskTarget,
  body: Partial<TaskFields>,
  { projectId, blockedByTaskIds, priorityLevelId, now }: { projectId: string | undefined; blockedByTaskIds: string[]; priorityLevelId: string | undefined; now: string },
): TableItem {
  return {
    pk: target.pk,
    sk: sortKeys.task.for(randomUUID()),
    type: "TASK",
    projectId,
    name: body.name,
    description: body.description,
    deadline: body.deadline ?? undefined,
    startDate: body.startDate ?? undefined,
    blockedByTaskIds,
    priorityLevelId,
    importance: body.importance ?? undefined,
    areaIds: target.sharedProjectId ? undefined : (body.areaIds ?? []),
    status: body.status ?? defaultStatusFor({ ...body, projectId }),
    completed: body.completed ?? false,
    subtasks: normalizeSubtasks(body.subtasks ?? []),
    assignedToUserId: body.assignedToUserId,
    involvedUserIds: body.involvedUserIds?.length ? body.involvedUserIds : undefined,
    // An agent can't pass its tasks off as the user's own.
    source: target.actorUserId !== target.userId ? "agent" : body.source,
    agentState: body.agentState,
    estimatedCost: body.estimatedCost ?? undefined,
    actualCost: body.actualCost ?? undefined,
    costUnknown: body.costUnknown && typeof body.estimatedCost !== "number" ? true : undefined,
    programId: body.programId ?? undefined,
    deskId: body.deskId ?? undefined,
    epicId: body.epicId ?? undefined,
    createdAt: now,
    updatedAt: now,
    createdBy: target.actorUserId,
  };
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
  await assertValidEpic(target.sharedProjectId, body.epicId);
  const priorityLevelId = target.sharedProjectId
    ? undefined
    : (body.priorityLevelId ?? (await resolveDefaultPriorityLevelId(target.userId, body)));
  await assertAtMostOneWorkArea(target.userId, body.areaIds ?? []);
  const item = taskItemOf(target, body, {
    projectId,
    blockedByTaskIds: await validBlockers(target.pk, null, body.blockedByTaskIds ?? []),
    priorityLevelId,
    now: new Date().toISOString(),
  });
  // A Workspace Project's task starts in its place (LIST.md).
  Object.assign(item, await placeOfNewTask(target.sharedProjectId, item));
  await putItem(item);
  if (body.epicId) await moveBetweenEpics((await workspaceOfProject(target.sharedProjectId!))!, sortKeys.task.idOf(item), null, body.epicId);
  return item;
}

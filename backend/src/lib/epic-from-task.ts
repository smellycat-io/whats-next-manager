import { randomUUID } from "crypto";
import type { EpicFromTaskInput, Subtask, Task } from "life-dashboard-shared-types";
import { MAX_SUBTASKS_TO_EPIC, whyNotAnEpic, WORDS, capitalized } from "life-dashboard-task-rules";
import { type TableItem, type TableWrite, MAX_WRITES_TOGETHER, getItem, projectPk, updateItem, workspacePk, writeTogether } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import { getEpic, tasksOfEpic, workspaceOfProject } from "./epics";
import { listProjectPeople } from "./members";
import { taskItemOf } from "./task-create";
import { queryTasks } from "./task-items";
import { placeOfNewTask } from "./task-places";
import { deleteTask, toTask } from "./tasks";

/**
 * Turning a Workspace Project's task into an epic, and back (EPICS.md,
 * From a task). The original isn't deleted: it's marked
 * `convertedToEpicId` and left out of every list (task-items.ts), keeping
 * what an epic can't hold and its comments. Each change is written all at
 * once or not at all.
 */

/** How long after converting Undo puts everything back as it was. */
export const UNDO_CONVERSION_MS = 5 * 60 * 1000;

const without = (ids: unknown, id: string) => ((ids as string[] | undefined) ?? []).filter((each) => each !== id);

/** A write changing a task only if nobody has changed it since it was read. */
function updateUnchanged(item: TableItem, updates: Record<string, unknown>): TableWrite {
  return { update: { pk: item.pk, sk: item.sk, updates, onlyIf: typeof item.updatedAt === "string" ? { updatedAt: item.updatedAt } : {} } };
}

async function writeAllOrConflict(writes: TableWrite[], what: string): Promise<void> {
  if (writes.length > MAX_WRITES_TOGETHER) throw badRequest(`${what} would change more than ${MAX_WRITES_TOGETHER} items at once`);
  if (!(await writeTogether(writes))) throw conflict("Something changed meanwhile. Nothing was changed; try again.");
}

/** A subtask as a task of its own, in the epic, where LIST.md puts it, with no Lead. A done one is finished now. */
async function taskFromSubtask(projectId: string, epicId: string, subtask: Subtask, actorUserId: string, now: string): Promise<TableItem> {
  const target = { pk: projectPk(projectId), sharedProjectId: projectId, userId: actorUserId, actorUserId };
  const fields = { name: subtask.name, status: subtask.status, completed: subtask.completed, deadline: subtask.deadline, importance: subtask.importance, epicId };
  const item = taskItemOf(target, fields, { projectId, blockedByTaskIds: [], priorityLevelId: undefined, now });
  if (subtask.completed) item.completedAt = now;
  return { ...item, ...(await placeOfNewTask(projectId, item)) };
}

/**
 * Turns a task into an epic with the fields the person confirmed. Its
 * subtasks become the epic's tasks in their order; tasks waiting on it
 * wait on the epic instead. Its Project and desk come with it. Returns
 * the epic.
 */
export async function convertTask(workspaceId: string, fields: EpicFromTaskInput, actorUserId: string): Promise<TableItem> {
  const { projectId, taskId } = fields;
  if ((await workspaceOfProject(projectId)) !== workspaceId) throw notFound("Task");
  const pk = projectPk(projectId);
  const task = await getItem(pk, sortKeys.task.for(taskId));
  if (!task || task.convertedToEpicId) throw notFound("Task");
  const refusal = whyNotAnEpic(toTask(task) as Task);
  if (refusal) throw badRequest(refusal);

  const now = new Date().toISOString();
  const epicId = randomUUID();
  const subtasks = ((task.subtasks as Subtask[] | undefined) ?? []).slice(0, MAX_SUBTASKS_TO_EPIC);
  const created = await Promise.all(subtasks.map((subtask) => taskFromSubtask(projectId, epicId, subtask, actorUserId, now)));
  const waiting = (await queryTasks(pk)).filter((item) => ((item.blockedByTaskIds as string[] | undefined) ?? []).includes(taskId));
  const blockers = (task.blockedByTaskIds as string[] | undefined) ?? [];
  const epic: TableItem = {
    pk: workspacePk(workspaceId),
    sk: sortKeys.epic.for(epicId),
    type: "EPIC",
    name: fields.name,
    description: fields.description ?? undefined,
    ownerUserId: fields.ownerUserId,
    projectId,
    deskId: task.deskId,
    status: "Open",
    taskIds: created.map((item) => sortKeys.task.idOf(item)),
    fromTaskId: taskId,
    blockedByTaskIds: blockers.length ? blockers : undefined,
    // What Undo takes back.
    convertedTaskIds: created.map((item) => sortKeys.task.idOf(item)),
    waitingBlockers: Object.fromEntries(waiting.map((item) => [sortKeys.task.idOf(item), item.blockedByTaskIds])),
    createdBy: actorUserId,
    createdAt: now,
    updatedAt: now,
  };
  await writeAllOrConflict(
    [
      { put: epic, ifNew: true },
      ...created.map((item): TableWrite => ({ put: item, ifNew: true })),
      updateUnchanged(task, { convertedToEpicId: epicId, convertedAt: now, convertedBy: actorUserId, updatedAt: now }),
      ...waiting.map((item) =>
        updateUnchanged(item, { blockedByTaskIds: without(item.blockedByTaskIds, taskId), blockedByEpicIds: [...without(item.blockedByEpicIds, epicId), epicId], updatedAt: now }),
      ),
    ],
    `Turning this task into ${WORDS.anEpic}`,
  );
  return epic;
}

/** A task-from epic, or not found. */
async function convertedEpic(workspaceId: string, epicId: string): Promise<{ epic: TableItem; task: TableItem; projectId: string }> {
  const epic = await getEpic(workspaceId, epicId);
  const projectId = epic?.projectId as string | undefined;
  const task = epic?.fromTaskId && projectId ? await getItem(projectPk(projectId), sortKeys.task.for(epic.fromTaskId as string)) : undefined;
  if (!epic || !task || task.convertedToEpicId !== epicId) throw notFound(`${capitalized(WORDS.epic)} turned from a task`);
  return { epic, task, projectId: projectId! };
}

/** Tasks that wait on the epic go back to waiting on the task: as they did before, for Undo, or with it added. */
function waitOnTaskAgain(waiting: TableItem[], epic: TableItem, taskId: string, now?: string): TableWrite[] {
  const before = (epic.waitingBlockers as Record<string, string[]> | undefined) ?? {};
  return waiting.map((item) => {
    const epics = without(item.blockedByEpicIds, sortKeys.epic.idOf(epic));
    const blockedByTaskIds = now ? [...without(item.blockedByTaskIds, taskId), taskId] : (before[sortKeys.task.idOf(item)] ?? [...without(item.blockedByTaskIds, taskId), taskId]);
    return updateUnchanged(item, { blockedByEpicIds: epics.length ? epics : null, blockedByTaskIds, ...(now && { updatedAt: now }) });
  });
}

async function tasksWaitingOn(projectId: string, epicId: string): Promise<TableItem[]> {
  return (await queryTasks(projectPk(projectId))).filter((item) => ((item.blockedByEpicIds as string[] | undefined) ?? []).includes(epicId));
}

/** Undo, right after converting: everything back exactly as it was, subtasks included. */
export async function undoConversion(workspaceId: string, epicId: string): Promise<TableItem> {
  const { epic, task, projectId } = await convertedEpic(workspaceId, epicId);
  if (Date.now() - Date.parse(epic.createdAt as string) > UNDO_CONVERSION_MS) throw conflict("It's too late to undo; make it a task again instead");
  const taskId = sortKeys.task.idOf(task);
  const created = (epic.convertedTaskIds as string[] | undefined) ?? [];
  await writeAllOrConflict(
    [
      { delete: { pk: epic.pk, sk: epic.sk } },
      ...created.map((id): TableWrite => ({ delete: { pk: projectPk(projectId), sk: sortKeys.task.for(id) } })),
      { update: { pk: task.pk, sk: task.sk, updates: { convertedToEpicId: null, convertedAt: null, convertedBy: null } } },
      ...waitOnTaskAgain(await tasksWaitingOn(projectId, epicId), epic, taskId),
    ],
    "Undoing this",
  );
  return (await getItem(task.pk, task.sk))!;
}

/**
 * Makes the epic a task again: the original comes back with its comments
 * and the epic's name, description and owner (as its Lead, if they're on
 * the Project). The epic's tasks stay in the Project, in no epic, and
 * don't come back as subtasks. Returns the task.
 */
export async function makeTaskAgain(workspaceId: string, epicId: string): Promise<TableItem> {
  const { epic, task, projectId } = await convertedEpic(workspaceId, epicId);
  const taskId = sortKeys.task.idOf(task);
  const now = new Date().toISOString();
  const onProject = (await listProjectPeople(projectId)).some((person) => person.userId === epic.ownerUserId);
  await writeAllOrConflict(
    [
      { delete: { pk: epic.pk, sk: epic.sk } },
      ...(await tasksOfEpic(workspaceId, epicId)).map((item) => updateUnchanged(item, { epicId: null, updatedAt: now })),
      {
        update: {
          pk: task.pk,
          sk: task.sk,
          updates: {
            convertedToEpicId: null,
            convertedAt: null,
            convertedBy: null,
            name: epic.name,
            description: (epic.description as string | undefined) ?? null,
            ...(onProject && { assignedToUserId: epic.ownerUserId }),
            subtasks: [],
            updatedAt: now,
          },
        },
      },
      ...waitOnTaskAgain(await tasksWaitingOn(projectId, epicId), epic, taskId, now),
    ],
    "Making this a task again",
  );
  return (await getItem(task.pk, task.sk))!;
}

/** Deleting an epic turned from a task deletes that task and its comments too; tasks that waited on the epic are free. */
export async function deleteTaskOfEpic(epic: TableItem): Promise<void> {
  const projectId = epic.projectId as string | undefined;
  if (!epic.fromTaskId || !projectId) return;
  const epicId = sortKeys.epic.idOf(epic);
  await Promise.all(
    (await tasksWaitingOn(projectId, epicId)).map((item) => {
      const epics = without(item.blockedByEpicIds, epicId);
      return updateItem(item.pk, item.sk, { blockedByEpicIds: epics.length ? epics : null });
    }),
  );
  await deleteTask(projectPk(projectId), epic.fromTaskId as string).catch(() => undefined);
}

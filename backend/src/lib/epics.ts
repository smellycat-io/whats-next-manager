import type { Epic, EpicStatus } from "life-dashboard-shared-types";
import { type TableItem, deleteItem, getItem, projectPk, queryByPk, updateItem, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, conflict } from "../http/errors";
import { addTaskUpdate } from "./tasks";
import { workspaceProjectIds } from "./workspace-projects";

/**
 * Epics (EPICS.md): `EPIC#<id>` in a Workspace's partition, each holding
 * its tasks' shared order. A task in one carries `epicId`; only a
 * Workspace Project's tasks can.
 */

export function toEpic(workspaceId: string, item: TableItem): Epic {
  return {
    id: sortKeys.epic.idOf(item),
    workspaceId,
    name: item.name as string,
    description: (item.description as string | undefined) ?? null,
    ownerUserId: item.ownerUserId as string,
    projectId: (item.projectId as string | undefined) ?? null,
    deskId: (item.deskId as string | undefined) ?? null,
    status: (item.status as EpicStatus | undefined) ?? "Open",
    taskIds: (item.taskIds as string[] | undefined) ?? [],
    createdAt: item.createdAt as string,
    closedAt: (item.closedAt as string | undefined) ?? null,
  };
}

export function getEpic(workspaceId: string, epicId: string): Promise<TableItem | undefined> {
  return getItem(workspacePk(workspaceId), sortKeys.epic.for(epicId));
}

/** The Workspace a shared Project belongs to, if any. */
export async function workspaceOfProject(projectId: string): Promise<string | null> {
  return ((await getItem(projectPk(projectId), METADATA_SK))?.workspaceId as string | undefined) ?? null;
}

/** Checks a task can go in this epic: an open one of its Project's Workspace, in that Project or in none. */
export async function assertValidEpic(sharedProjectId: string | undefined, epicId: unknown): Promise<void> {
  if (epicId === undefined || epicId === null) return;
  if (typeof epicId !== "string") throw badRequest("epicId must be an epic's id");
  const workspaceId = sharedProjectId && (await workspaceOfProject(sharedProjectId));
  if (!workspaceId) throw badRequest("Only a Workspace Project's tasks can be in an epic");
  const epic = await getEpic(workspaceId, epicId);
  if (!epic) throw badRequest("epicId must be an epic of the task's Workspace");
  if (epic.status === "Closed") throw badRequest(`${epic.name} is closed`);
  if (epic.projectId && epic.projectId !== sharedProjectId) throw badRequest(`${epic.name} is in another Project`);
}

/** Tries before giving up when others keep changing the same epic. */
const ORDER_TRIES = 5;

/**
 * Rewrites an epic's task order from the one it has now. The write holds
 * only if nobody changed the epic since it was read (its updatedAt), and
 * is tried again otherwise, so overlapping changes don't drop a task.
 * Undefined when there's no such epic.
 */
export async function changeEpicOrder(workspaceId: string, epicId: string, next: (taskIds: string[]) => string[]): Promise<TableItem | undefined> {
  for (let attempt = 0; attempt < ORDER_TRIES; attempt += 1) {
    const epic = await getEpic(workspaceId, epicId);
    if (!epic) return undefined;
    const taskIds = next((epic.taskIds as string[] | undefined) ?? []);
    const saved = await updateItem(epic.pk, epic.sk, { taskIds, updatedAt: new Date().toISOString() }, { updatedAt: epic.updatedAt });
    if (saved) return saved;
  }
  throw conflict("Others are changing this epic right now; try again");
}

/** Takes a task out of one epic's order and puts it at the bottom of another's (EPICS.md, Order). */
export async function moveBetweenEpics(workspaceId: string, taskId: string, from: string | null, to: string | null): Promise<void> {
  const without = (taskIds: string[]) => taskIds.filter((id) => id !== taskId);
  if (from) await changeEpicOrder(workspaceId, from, without);
  if (to) await changeEpicOrder(workspaceId, to, (taskIds) => [...without(taskIds), taskId]);
}

/** Deletes a deleted Project's epics and its epic order; its tasks go with the Project. */
export async function deleteEpicsOfProject(workspaceId: string, projectId: string): Promise<void> {
  const pk = workspacePk(workspaceId);
  const epics = (await queryByPk(pk, sortKeys.epic.prefix)).filter((epic) => epic.projectId === projectId);
  await Promise.all([...epics.map((epic) => deleteItem(pk, epic.sk)), deleteItem(pk, sortKeys.epicOrder.for(`project:${projectId}`))]);
}

/** "Put in epic Form the MAF trust", "Moved from epic A to epic B", "Taken out of epic A". */
async function changeText(workspaceId: string, before: string | null, after: string | null): Promise<string> {
  const nameOf = async (epicId: string) => ((await getEpic(workspaceId, epicId))?.name as string | undefined) ?? "an epic since deleted";
  if (before && after) return `Moved from epic ${await nameOf(before)} to epic ${await nameOf(after)}`;
  if (after) return `Put in epic ${await nameOf(after)}`;
  return `Taken out of epic ${await nameOf(before as string)}`;
}

/** Notes a person's change of a task's epic in its log, with what Undo needs (EPICS.md, Task log). */
export async function logEpicChange(taskPk: string, taskId: string, workspaceId: string, actorUserId: string, before: string | null, after: string | null): Promise<void> {
  const text = await changeText(workspaceId, before, after);
  await addTaskUpdate(taskPk, taskId, { kind: "change", text, actorUserId }, { change: { field: "epicId", before, after, undone: false } });
}

/** Every task in an epic, across the Workspace's Projects, with the partition it's in. */
export async function tasksOfEpic(workspaceId: string, epicId: string): Promise<TableItem[]> {
  const partitions = await Promise.all((await workspaceProjectIds(workspaceId)).map((projectId) => queryByPk(projectPk(projectId), sortKeys.task.prefix)));
  return partitions.flat().filter((item) => item.epicId === epicId);
}

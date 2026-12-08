import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { listMembers } from "./members";
import { resolveHighestUrgencyPriorityLevelId } from "./priority-resolution";
import { projectScope } from "./scopes";
import { deleteSharedProject, startSharedProject } from "./shared-projects";
import { taskUpdatesPrefix } from "./tasks";

// A task an agent is in the middle of can't move: its worker would lose it.
const AGENT_WORKING_STATES = new Set(["claimed", "running"]);

/** Copies items into partition `pk`, changing what `adjust` says. */
async function copyInto(pk: string, items: TableItem[], adjust: (item: TableItem) => Record<string, unknown> = () => ({})) {
  await Promise.all(
    items.map((item) => {
      const copy: TableItem = { ...item, pk, ...adjust(item) };
      // putItem drops undefined attributes, which is how fields are removed.
      return putItem(copy);
    }),
  );
}

async function deleteAll(items: TableItem[]): Promise<void> {
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

/** A task's progress logs, from the partition it's in. */
async function updatesOf(tasks: TableItem[]): Promise<TableItem[]> {
  const logs = await Promise.all(tasks.map((task) => queryByPk(task.pk, taskUpdatesPrefix(sortKeys.task.idOf(task)))));
  return logs.flat();
}

/**
 * Shares a personal project (COLLABORATION.md, Sharing an existing
 * project): it, its tasks and their progress logs move to the Project's
 * own partition under the same id, and the user becomes its owner.
 *
 * Copies are written before the originals are deleted, so a failed share
 * can be retried: it carries on while the personal project still exists.
 */
export async function shareProject(userId: string, owner: Account, projectId: string, workspaceId?: string) {
  const personalPk = userPk(userId);
  const project = await getItem(personalPk, sortKeys.project.for(projectId));
  if (!project) throw notFound("Project");

  const allTasks = await queryByPk(personalPk, sortKeys.task.prefix);
  const tasks = allTasks.filter((task) => task.projectId === projectId);
  const busy = tasks.find((task) => AGENT_WORKING_STATES.has(task.agentState as string));
  if (busy) throw conflict(`An agent is working on "${busy.name}"; share the project once it's done`);

  const movingIds = new Set(tasks.map((task) => sortKeys.task.idOf(task)));
  const insideProject = (ids: unknown) => ((ids as string[] | undefined) ?? []).filter((id) => movingIds.has(id));
  const updates = await updatesOf(tasks);

  const sharedPk = projectPk(projectId);
  await copyInto(sharedPk, tasks, (task) => ({
    priorityLevelId: undefined,
    areaIds: undefined,
    blockedByTaskIds: insideProject(task.blockedByTaskIds),
    // Agents can't claim shared tasks, so queued work is dropped.
    agentState: task.agentState === "queued" ? undefined : task.agentState,
  }));
  await copyInto(sharedPk, updates);
  const shared = await startSharedProject(projectId, {
    name: project.name as string,
    ownerId: userId,
    owner,
    areaIds: (project.areaIds as string[] | undefined) ?? [],
    workspaceId,
  });

  // Personal tasks that waited on a moved task can't reach it any more.
  const now = new Date().toISOString();
  await Promise.all(
    allTasks
      .filter((task) => !movingIds.has(sortKeys.task.idOf(task)))
      .filter((task) => ((task.blockedByTaskIds as string[] | undefined) ?? []).some((id) => movingIds.has(id)))
      .map((task) =>
        updateItem(personalPk, task.sk, {
          blockedByTaskIds: (task.blockedByTaskIds as string[]).filter((id) => !movingIds.has(id)),
          updatedAt: now,
        }),
      ),
  );
  await deleteAll([...updates, ...tasks]);
  await deleteItem(personalPk, project.sk);
  return shared;
}

/**
 * Makes a shared Project personal again once its owner is the only one on
 * it and it isn't in a Workspace (COLLABORATION.md, Moving a Project back). The owner's private Areas
 * become the project's, its tasks take their ladder level from them, and
 * assignees, settings, invites and links go.
 */
export async function unshareProject(userId: string, projectId: string): Promise<TableItem> {
  if ((await listMembers(projectScope(projectId))).some((member) => member.userId !== userId)) {
    throw conflict("Remove everyone else from the Project before making it personal");
  }
  const sharedPk = projectPk(projectId);
  const personalPk = userPk(userId);
  const [metadata, membership, tasks] = await Promise.all([
    getItem(sharedPk, METADATA_SK),
    getItem(personalPk, sortKeys.projectMembership.for(projectId)),
    queryByPk(sharedPk, sortKeys.task.prefix),
  ]);
  if (!metadata) throw notFound("Project");
  // Its Workspace's people still reach it.
  if (metadata.workspaceId) throw conflict("A Workspace's Project can't be made personal");

  const areaIds = (membership?.areaIds as string[] | undefined) ?? [];
  const priorityLevelId = await resolveHighestUrgencyPriorityLevelId(userId, areaIds);
  await copyInto(personalPk, tasks, () => ({ assignedToUserId: undefined, priorityLevelId, areaIds: [] }));
  await copyInto(personalPk, await updatesOf(tasks));

  const project: TableItem = { pk: personalPk, sk: sortKeys.project.for(projectId), type: "PROJECT", name: metadata.name, areaIds };
  await putItem(project);
  await deleteSharedProject(projectId);
  return project;
}

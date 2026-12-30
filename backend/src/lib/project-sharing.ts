import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { listMembers } from "./members";
import { resolveHighestUrgencyPriorityLevelId } from "./priority-resolution";
import { projectScope } from "./scopes";
import { moveSpaceContent, spaceFrom } from "./spaces";
import { deleteSharedProject, startSharedProject } from "./shared-projects";
import { assertNoAgentWorking, deleteAll, personalProjectTasks, unblockFrom, updatesOf } from "./project-tasks";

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

/**
 * Shares a personal project (COLLABORATION.md, Sharing an existing
 * project): it, its tasks, their progress logs, its Drive and its chats move to the Project's
 * own partition under the same id, and the user becomes its owner.
 *
 * Copies are written before the originals are deleted, so a failed share
 * can be retried: it carries on while the personal project still exists.
 */
export async function shareProject(userId: string, owner: Account, projectId: string, workspaceId?: string) {
  const personalPk = userPk(userId);
  const project = await getItem(personalPk, sortKeys.project.for(projectId));
  if (!project) throw notFound("Project");

  const { tasks, allTasks } = await personalProjectTasks(personalPk, projectId);
  assertNoAgentWorking(tasks, "share the project");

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
  await moveSpaceContent(spaceFrom({ kind: "project", id: projectId, ownerId: userId }), spaceFrom({ kind: "project", id: projectId, ownerId: null }));
  const shared = await startSharedProject(projectId, {
    name: project.name as string,
    ownerId: userId,
    owner,
    areaIds: (project.areaIds as string[] | undefined) ?? [],
    workspaceId,
  });

  // Personal tasks that waited on a moved task can't reach it any more.
  await unblockFrom(personalPk, allTasks, movingIds);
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
  await copyInto(personalPk, tasks, () => ({ assignedToUserId: undefined, involvedUserIds: undefined, priorityLevelId, areaIds: [] }));
  await copyInto(personalPk, await updatesOf(tasks));
  await moveSpaceContent(spaceFrom({ kind: "project", id: projectId, ownerId: null }), spaceFrom({ kind: "project", id: projectId, ownerId: userId }));

  const project: TableItem = { pk: personalPk, sk: sortKeys.project.for(projectId), type: "PROJECT", name: metadata.name, areaIds };
  await putItem(project);
  await deleteSharedProject(projectId);
  return project;
}

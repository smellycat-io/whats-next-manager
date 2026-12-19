import { type TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { filedUnder, toArea } from "./areas";
import { Archive } from "./chat-archive";
import { join, listMembers, removeMember } from "./members";
import { assertUnbilled } from "./personal-projects";
import { resolveHighestUrgencyPriorityLevelId } from "./priority-resolution";
import { NO_ACCESS, type ProjectRole, projectRole } from "./project-roles";
import { shareProject, unshareProject } from "./project-sharing";
import { assertNoAgentWorking, personalProjectTasks } from "./project-tasks";
import { type Scope, projectScope, workspaceScope } from "./scopes";
import { moveIntoWorkspace, startSharedProject } from "./shared-projects";
import { deleteTracker, moveSpaceContent, spaceFrom } from "./spaces";
import { workspaceProjectIds } from "./workspace-projects";
import { createWorkspace, deleteWorkspace } from "./workspaces";

/**
 * Changing a space's kind (SPACES.md). Ids stay the same, so links to the
 * space's documents and chats keep working.
 */

/**
 * Turning a project into a Workspace (SPACES.md, Changing a space's kind):
 * a Workspace with the project's name is made, with the caller as its
 * owner, and the project moves into it as its first Project, keeping its
 * tasks, Documents and manager chats. The Workspace takes the project's
 * Area. A shared project's people join the Workspace with the role they
 * had on the project.
 */
export async function projectToWorkspace(userId: string, account: Account, projectId: string) {
  const personal = await getItem(userPk(userId), sortKeys.project.for(projectId));
  const shared = personal ? undefined : await getItem(projectPk(projectId), METADATA_SK);
  if (!personal && !shared) throw notFound("Project");
  if (shared?.workspaceId) throw conflict("The Project is already in a Workspace");

  const name = ((personal ?? shared)!.name as string);
  const workspace = await createWorkspace(name, userId, account);
  const areaIds = filedUnder(personal ?? (await getItem(userPk(userId), sortKeys.projectMembership.for(projectId))));
  await updateItem(userPk(userId), sortKeys.workspaceMembership.for(workspace.id), { areaIds });

  if (personal) {
    await shareProject(userId, account, projectId, workspace.id);
  } else {
    for (const member of await listMembers(projectScope(projectId))) {
      if (member.userId === userId || member.role === NO_ACCESS) continue;
      await join(workspaceScope(workspace.id), member.userId, { email: member.email as string, displayName: member.displayName as string | null }, member.role as ProjectRole, "direct");
    }
    await moveIntoWorkspace(projectId, workspace.id, userId);
  }
  return { ...workspace, areaIds };
}

/**
 * Turning a Workspace with no Projects into a shared Project of the same
 * name and id (SPACES.md, Changing a space's kind). Everyone on it stays,
 * with the same role, and keeps their own Area filing. Its Documents,
 * manager chats, tracker and budget move over. A Project outside a
 * Workspace has no Chat, so its chats are archived as transcripts
 * (`Archive`) before the Workspace goes.
 */
export async function workspaceToProject(userId: string, account: Account, workspaceId: string) {
  const metadata = await getItem(workspacePk(workspaceId), METADATA_SK);
  if (!metadata) throw notFound("Workspace");
  if ((await workspaceProjectIds(workspaceId)).length) throw conflict("Only a Workspace with no Projects can become a Project");
  const name = metadata.name as string;
  const filingOf = async (memberId: string) => filedUnder(await getItem(userPk(memberId), sortKeys.workspaceMembership.for(workspaceId)));

  const project = await startSharedProject(workspaceId, { name, ownerId: userId, owner: account, areaIds: await filingOf(userId) });
  for (const member of await listMembers(workspaceScope(workspaceId))) {
    if (member.userId === userId) continue;
    await join(projectScope(workspaceId), member.userId, { email: member.email as string, displayName: member.displayName as string | null }, member.role as ProjectRole, "direct");
    await updateItem(userPk(member.userId), sortKeys.projectMembership.for(workspaceId), { areaIds: await filingOf(member.userId) });
  }
  const to = spaceFrom({ kind: "project", id: workspaceId, ownerId: null });
  await new Archive(to.drive, userId, name).workspaceChats(workspaceId);
  await moveSpaceContent(spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null }), to);
  await deleteWorkspace(workspaceId);
  return project;
}

/* Into an Area: Areas are personal, so everyone else leaves (SPACES.md). */

/**
 * The Area a space becomes, with its name and id: a life Area whose
 * priority level comes from the Area the space was filed under, or else
 * the person's least urgent level. They can change both in its settings.
 */
async function newArea(userId: string, id: string, name: string, filing: string[]): Promise<TableItem> {
  const pk = userPk(userId);
  const levels = (await queryByPk(pk, sortKeys.priorityLevel.prefix)).sort((a, b) => (b.order as number) - (a.order as number));
  const defaultPriorityLevelId = (await resolveHighestUrgencyPriorityLevelId(userId, filing)) ?? (levels[0] ? sortKeys.priorityLevel.idOf(levels[0]) : undefined);
  if (!defaultPriorityLevelId) throw conflict("Add a priority level first, for the new Area to use");
  const area: TableItem = { pk, sk: sortKeys.area.for(id), type: "AREA", name, kind: "life", defaultPriorityLevelId };
  await putItem(area);
  return area;
}

/** Takes everyone but the person off a Project or Workspace. */
async function leaveOnly(scope: Scope, userId: string): Promise<void> {
  for (const member of await listMembers(scope)) if (member.userId !== userId) await removeMember(scope, member.userId);
}

/**
 * Turning a Workspace into an Area. Its chat is archived first (each
 * private chat to its members' Homes), then its tracker as spreadsheets;
 * its Documents, manager chats and budget move to the Area. Everyone else
 * leaves it. Its Projects stay shared Projects, now in no Workspace and
 * filed under the new Area, with the person on each in the role they had
 * (people on a Project directly stay on it).
 */
export async function workspaceToArea(userId: string, account: Account, workspaceId: string) {
  const metadata = await getItem(workspacePk(workspaceId), METADATA_SK);
  if (!metadata) throw notFound("Workspace");
  const name = metadata.name as string;
  const workspace = spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null });
  const area = await newArea(userId, workspaceId, name, filedUnder(await getItem(userPk(userId), sortKeys.workspaceMembership.for(workspaceId))));
  const to = spaceFrom({ kind: "area", id: workspaceId, ownerId: userId });

  const archive = new Archive(to.drive, userId, name);
  await archive.workspaceChats(workspaceId);
  await archive.tracker(workspace);
  await deleteTracker(workspace);
  await moveSpaceContent(workspace, to);

  const projectIds = await workspaceProjectIds(workspaceId);
  const roles = new Map(await Promise.all(projectIds.map(async (projectId) => [projectId, await projectRole(projectId, userId)] as const)));
  await leaveOnly(workspaceScope(workspaceId), userId);
  for (const projectId of projectIds) {
    const role = roles.get(projectId);
    if (role) await join(projectScope(projectId), userId, account, role, "direct");
    await updateItem(projectPk(projectId), METADATA_SK, { workspaceId: null });
    await deleteItem(workspacePk(workspaceId), sortKeys.project.for(projectId));
    if (role) await updateItem(userPk(userId), sortKeys.projectMembership.for(projectId), { areaIds: [workspaceId] });
  }
  await deleteWorkspace(workspaceId);
  return toArea(area);
}

/**
 * Turning a project in no Workspace into an Area. Its tasks become the
 * Area's own, and its Documents and manager chats move to it. A shared
 * project's tracker is archived as spreadsheets and everyone else leaves
 * it first. Refused while it has contracts or logged time.
 */
export async function projectToArea(userId: string, projectId: string) {
  const pk = userPk(userId);
  let personal = await getItem(pk, sortKeys.project.for(projectId));
  const metadata = personal ? undefined : await getItem(projectPk(projectId), METADATA_SK);
  if (!personal && !metadata) throw notFound("Project");
  if (metadata?.workspaceId) throw conflict("A Workspace's Project can't become an Area; the Workspace can");
  await assertUnbilled(userId, projectId, "made an Area");
  const name = (personal ?? metadata)!.name as string;
  const filing = filedUnder(personal ?? (await getItem(pk, sortKeys.projectMembership.for(projectId))));
  if (personal) assertNoAgentWorking((await personalProjectTasks(pk, projectId)).tasks, "make it an Area");

  const area = await newArea(userId, projectId, name, filing);
  const to = spaceFrom({ kind: "area", id: projectId, ownerId: userId });
  if (!personal) {
    const shared = spaceFrom({ kind: "project", id: projectId, ownerId: null });
    await new Archive(to.drive, userId, name).tracker(shared);
    await deleteTracker(shared);
    await leaveOnly(projectScope(projectId), userId);
    personal = await unshareProject(userId, projectId);
  }
  for (const task of (await personalProjectTasks(pk, projectId)).tasks) await updateItem(pk, task.sk, { projectId: null, areaIds: [projectId] });
  await moveSpaceContent(spaceFrom({ kind: "project", id: projectId, ownerId: userId }), to);
  await deleteItem(pk, personal.sk);
  return toArea(area);
}

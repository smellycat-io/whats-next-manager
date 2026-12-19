import { getItem, projectPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { filedUnder } from "./areas";
import { archiveWorkspaceChats } from "./chat-archive";
import { join, listMembers } from "./members";
import { NO_ACCESS, type ProjectRole } from "./project-roles";
import { shareProject } from "./project-sharing";
import { projectScope, workspaceScope } from "./scopes";
import { moveIntoWorkspace, startSharedProject } from "./shared-projects";
import { moveSpaceContent, spaceFrom } from "./spaces";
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
 * (`archiveWorkspaceChats`) before the Workspace goes.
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
  await archiveWorkspaceChats(workspaceId, name, to.drive, userId);
  await moveSpaceContent(spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null }), to);
  await deleteWorkspace(workspaceId);
  return project;
}

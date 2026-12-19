import { getItem, projectPk, updateItem, userPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import type { Account } from "../auth/account";
import { filedUnder } from "./areas";
import { join, listMembers } from "./members";
import { NO_ACCESS, type ProjectRole } from "./project-roles";
import { shareProject } from "./project-sharing";
import { projectScope, workspaceScope } from "./scopes";
import { moveIntoWorkspace } from "./shared-projects";
import { createWorkspace } from "./workspaces";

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

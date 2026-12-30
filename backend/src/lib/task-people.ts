import { type ProjectMember, toRole } from "life-dashboard-shared-types";
import { invitedEmail, invitedPersonId, taskPeopleProblem } from "life-dashboard-task-rules";
import { type TableItem, getItem, projectPk, queryByPk, updateItem } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { type ProjectRole, canBeAssigned, projectRole } from "./project-roles";
import { workspaceScope } from "./scopes";

/**
 * A shared task's people (COLLABORATION.md, Task people): its Lead
 * (`assignedToUserId`), who must be able to take tasks, and those
 * Involved (`involvedUserIds`), anyone with access to the Project. Either
 * can be someone invited by email who hasn't joined, as `invite:<email>`;
 * joining makes those tasks theirs.
 */

/** The people invited to a Project by email who haven't joined: its own invites, and its Workspace's that reach it. */
export async function invitedProjectPeople(projectId: string): Promise<ProjectMember[]> {
  const metadata = await getItem(projectPk(projectId), METADATA_SK);
  const workspaceId = metadata?.workspaceId as string | undefined;
  const own = await queryByPk(projectPk(projectId), sortKeys.emailInvite.prefix);
  const fromWorkspace = workspaceId
    ? (await queryByPk(workspaceScope(workspaceId).pk, sortKeys.emailInvite.prefix)).filter((invite) => {
        const only = invite.projectIds as string[] | undefined;
        return !only || only.includes(projectId);
      })
    : [];
  const seen = new Set<string>();
  return [...own.map((invite) => [invite, "project"] as const), ...fromWorkspace.map((invite) => [invite, "workspace"] as const)].flatMap(([invite, via]) => {
    const email = invite.email as string;
    if (seen.has(email)) return [];
    seen.add(email);
    return [{ userId: invitedPersonId(email), role: toRole(invite.role) as ProjectRole, email, displayName: null, joinedAt: null, via, pending: true }];
  });
}

/** A person's role on a Project: their own or their Workspace's, or for someone invited, the role they were invited with. */
async function roleOf(projectId: string, personId: string, invited: () => Promise<ProjectMember[]>): Promise<ProjectRole | undefined> {
  if (!invitedEmail(personId)) return projectRole(projectId, personId);
  return (await invited()).find((person) => person.userId === personId)?.role as ProjectRole | undefined;
}

/**
 * Checks a change to a task's Lead or Involved, against what it has now
 * (`current`, none for a new task): only shared tasks have people; the
 * Lead can take tasks there; each Involved person has access; no one is
 * both. Changing the Lead leaves Involved as it is.
 */
export async function assertTaskPeople(projectId: string | undefined, body: { assignedToUserId?: string | null; involvedUserIds?: string[] }, current?: TableItem): Promise<void> {
  const { assignedToUserId: lead, involvedUserIds: involved } = body;
  if (lead === undefined && involved === undefined) return;
  if (!projectId) {
    if (lead || involved?.length) throw badRequest("Only tasks in shared Projects have a Lead or people Involved");
    return;
  }
  if (involved !== undefined && (!Array.isArray(involved) || involved.some((id) => typeof id !== "string"))) throw badRequest("involvedUserIds must be a list of people");
  const finalLead = lead !== undefined ? lead : ((current?.assignedToUserId as string | undefined) ?? null);
  const finalInvolved = involved ?? ((current?.involvedUserIds as string[] | undefined) ?? []);
  const problem = taskPeopleProblem(finalLead, finalInvolved);
  if (problem) throw badRequest(problem);

  let invitedCache: Promise<ProjectMember[]> | undefined;
  const invited = () => (invitedCache ??= invitedProjectPeople(projectId));
  if (lead && !canBeAssigned(await roleOf(projectId, lead, invited))) throw badRequest("The Lead must be someone on the Project who can take tasks");
  for (const personId of involved ?? []) {
    if (!(await roleOf(projectId, personId, invited))) throw badRequest("Everyone Involved must be on the Project");
  }
}

/**
 * Hands a person's place on a Project's tasks to someone else: their Lead
 * to `lead` and their Involved to `involved` (null drops them). Someone who
 * ends up both stays the Lead only. For joining (an invite becomes the
 * person), and leaving.
 */
export async function handOverTaskPeople(projectId: string, from: string, { lead, involved }: { lead: string | null; involved: string | null }): Promise<void> {
  const pk = projectPk(projectId);
  const now = new Date().toISOString();
  const tasks = await queryByPk(pk, sortKeys.task.prefix);
  await Promise.all(
    tasks.flatMap((task) => {
      const wasLead = task.assignedToUserId === from;
      const people = (task.involvedUserIds as string[] | undefined) ?? [];
      if (!wasLead && !people.includes(from)) return [];
      const newLead = wasLead ? lead : ((task.assignedToUserId as string | undefined) ?? null);
      const newInvolved = [...new Set(people.flatMap((id) => (id !== from ? [id] : involved ? [involved] : [])))].filter((id) => id !== newLead);
      return [updateItem(pk, task.sk, { assignedToUserId: newLead, involvedUserIds: newInvolved, updatedAt: now })];
    }),
  );
}

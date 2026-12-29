import type { AccessRequest, JoinTarget, MyWorkspaceAccess } from "life-dashboard-shared-types";
import { type TableItem, deleteItem, getItem, putItem, queryByPk, projectPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, conflict, notFound } from "../http/errors";
import { limitToDesks } from "./desk-access";
import { limitToProjects } from "./members";
import { toRole } from "life-dashboard-shared-types";
import { type Space, spaceFrom } from "./spaces";
import { workspaceProjectIds } from "./workspace-projects";

/**
 * Asking to join (PERMISSIONS.md, Profiles): a Workspace member limited to
 * some of its Projects or desks sees the others marked "anyone can ask to
 * join" (`joinable`) on their profile and can ask. An owner or Manager
 * approves, which adds it to their list, or declines. Anything not marked
 * stays hidden, as before.
 */

type Kind = JoinTarget["kind"];
const requestKey = (userId: string, kind: Kind, id: string) => sortKeys.accessRequest.for(`${userId}#${kind}#${id}`);

function assertKind(kind: unknown): asserts kind is Kind {
  if (kind !== "project" && kind !== "desk") throw badRequest('kind must be "project" or "desk"');
}

async function memberOf(workspaceId: string, userId: string): Promise<TableItem> {
  const member = await getItem(workspacePk(workspaceId), sortKeys.member.for(userId));
  if (!member) throw notFound("Workspace");
  return member;
}

/** Every Project and desk in a Workspace, each as a join target with whether it's marked joinable. */
async function targetsOf(workspaceId: string): Promise<(JoinTarget & { joinable: boolean; projectId: string | null })[]> {
  const workspace = await getItem(workspacePk(workspaceId), METADATA_SK);
  const projectIds = await workspaceProjectIds(workspaceId);
  const projects = (await Promise.all(projectIds.map(async (id) => ({ id, metadata: await getItem(projectPk(id), METADATA_SK) })))).filter(({ metadata }) => metadata);
  const spaces: { space: Space; name: string; projectId: string | null }[] = [
    { space: spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null }), name: (workspace?.name as string) ?? "Workspace", projectId: null },
    ...projects.map(({ id, metadata }) => ({ space: spaceFrom({ kind: "project", id, ownerId: null }), name: metadata!.name as string, projectId: id })),
  ];
  const desks = await Promise.all(
    spaces.map(async ({ space, name, projectId }) =>
      (await queryByPk(space.pk, space.desks.prefix)).map((desk) => ({ kind: "desk" as const, id: space.desks.idOf(desk), name: desk.name as string, spaceName: name, joinable: desk.joinable === true, projectId })),
    ),
  );
  return [
    ...projects.map(({ id, metadata }) => ({ kind: "project" as const, id, name: metadata!.name as string, spaceName: (workspace?.name as string) ?? "Workspace", joinable: metadata!.joinable === true, projectId: id })),
    ...desks.flat(),
  ];
}

/** Whether a member is kept out of a target by their limits, and so could ask for it. */
async function limitedOut(member: TableItem, target: { kind: Kind; id: string; projectId: string | null }): Promise<boolean> {
  const projects = member.projectIds as string[] | null | undefined;
  const reaches = (projectId: string) => !Array.isArray(projects) || projects.includes(projectId);
  if (target.kind === "project") {
    // Someone with their own role on the Project (even no access) was placed there by hand: nothing to ask.
    const own = await getItem(projectPk(target.id), sortKeys.member.for(sortKeys.member.idOf(member)));
    return !own && !reaches(target.id);
  }
  const desks = member.deskIds as string[] | null | undefined;
  // A desk in a Project they don't reach comes once they have the Project.
  return Array.isArray(desks) && !desks.includes(target.id) && (target.projectId === null || reaches(target.projectId));
}

const asTarget = ({ kind, id, name, spaceName }: JoinTarget): JoinTarget => ({ kind, id, name, spaceName });

/** The caller's access on a Workspace, for their profile. */
export async function myAccess(workspaceId: string, userId: string): Promise<MyWorkspaceAccess> {
  const member = await memberOf(workspaceId, userId);
  const [targets, requests] = await Promise.all([targetsOf(workspaceId), queryByPk(workspacePk(workspaceId), sortKeys.accessRequest.for(`${userId}#`))]);
  const asked = new Set(requests.map((request) => `${request.kind}#${request.targetId}`));
  const open = [];
  for (const target of targets) if (target.joinable && (await limitedOut(member, target))) open.push(target);
  return {
    role: toRole(member.role) ?? "viewer",
    projectIds: Array.isArray(member.projectIds) ? (member.projectIds as string[]) : null,
    deskIds: Array.isArray(member.deskIds) ? (member.deskIds as string[]) : null,
    joinable: open.filter((target) => !asked.has(`${target.kind}#${target.id}`)).map(asTarget),
    requested: open.filter((target) => asked.has(`${target.kind}#${target.id}`)).map(asTarget),
  };
}

/** Asks to join a joinable Project or desk the caller is limited out of. */
export async function askToJoin(workspaceId: string, userId: string, kind: unknown, id: unknown): Promise<MyWorkspaceAccess> {
  assertKind(kind);
  const member = await memberOf(workspaceId, userId);
  const target = (await targetsOf(workspaceId)).find((each) => each.kind === kind && each.id === id);
  // One that isn't marked, or that they're already on, reads as not found: nothing to ask for.
  if (!target || !target.joinable || !(await limitedOut(member, target))) throw notFound(kind === "project" ? "Project" : "Desk");
  const key = requestKey(userId, kind, target.id);
  if (await getItem(workspacePk(workspaceId), key)) throw conflict("You've asked already");
  await putItem({ pk: workspacePk(workspaceId), sk: key, type: "ACCESS_REQUEST", userId, kind, targetId: target.id, requestedAt: new Date().toISOString() });
  return myAccess(workspaceId, userId);
}

/** The Workspace's open requests, oldest first, for its owners and Managers. Requests for something gone or no longer limited are dropped. */
export async function listAccessRequests(workspaceId: string): Promise<AccessRequest[]> {
  const pk = workspacePk(workspaceId);
  const [items, targets] = await Promise.all([queryByPk(pk, sortKeys.accessRequest.prefix), targetsOf(workspaceId)]);
  const requests: AccessRequest[] = [];
  for (const item of items) {
    const member = await getItem(pk, sortKeys.member.for(item.userId as string));
    const target = targets.find((each) => each.kind === item.kind && each.id === item.targetId);
    if (!member || !target || !(await limitedOut(member, target))) {
      await deleteItem(pk, item.sk);
      continue;
    }
    requests.push({ userId: item.userId as string, name: ((member.displayName ?? member.email) as string | undefined) ?? "Someone", target: asTarget(target), requestedAt: item.requestedAt as string });
  }
  return requests.sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
}

/** Approves (adds the Project or desk to their list) or declines a request; either way it's gone. */
export async function decideAccessRequest(workspaceId: string, input: { userId?: unknown; kind?: unknown; id?: unknown }, approve: boolean): Promise<void> {
  assertKind(input.kind);
  if (typeof input.userId !== "string" || typeof input.id !== "string") throw badRequest("userId and id are required");
  const pk = workspacePk(workspaceId);
  const key = requestKey(input.userId, input.kind, input.id);
  if (!(await getItem(pk, key))) throw notFound("Request");
  await deleteItem(pk, key);
  if (!approve) return;
  const member = await memberOf(workspaceId, input.userId);
  if (input.kind === "project") {
    const only = member.projectIds as string[] | null | undefined;
    if (Array.isArray(only)) await limitToProjects(workspaceId, input.userId, [...only, input.id]);
  } else {
    const only = member.deskIds as string[] | null | undefined;
    if (Array.isArray(only)) await limitToDesks(workspaceId, input.userId, [...only, input.id]);
  }
}

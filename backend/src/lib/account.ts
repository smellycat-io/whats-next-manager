import { TableItem, deleteItem, getItem, queryByPk, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { deleteStoredFiles } from "./drive";
import { assertAnotherOwnerRemains, removeMember } from "./members";
import { type Scope, projectScope, workspaceScope } from "./scopes";
import { audit } from "./audit";

/** The app's own bookkeeping, kept out of an export. */
const NOT_EXPORTED = new Set(["pk", "ttl"]);

/**
 * Everything kept in the person's own partition, for them to take away
 * (SECURITY.md, Your data): Areas, personal projects and their tasks,
 * notes and file listings, time, clients, settings and connections.
 * Shared Projects and Workspaces belong to everyone on them, so they're
 * not included.
 */
export async function exportAccount(userId: string) {
  const items = await queryByPk(userPk(userId));
  return {
    exportedAt: new Date().toISOString(),
    items: items.map((item) => Object.fromEntries(Object.entries(item).filter(([field]) => !NOT_EXPORTED.has(field)))),
  };
}

/** The shared Projects and Workspaces the person is on directly. */
async function directSpaces(userId: string, items: TableItem[]): Promise<Scope[]> {
  const workspaces = items.filter((item) => item.sk.startsWith(sortKeys.workspaceMembership.prefix)).map((item) => workspaceScope(sortKeys.workspaceMembership.idOf(item)));
  const projects = items.filter((item) => item.sk.startsWith(sortKeys.projectMembership.prefix)).map((item) => projectScope(sortKeys.projectMembership.idOf(item)));
  // A Project reached only through its Workspace has a lookup but no member item.
  const direct = await Promise.all(projects.map(async (scope) => ((await getItem(scope.pk, sortKeys.member.for(userId))) ? scope : null)));
  return [...workspaces, ...direct.filter((scope): scope is Scope => scope !== null)];
}

/**
 * Deletes the person's data: they leave every shared Project and
 * Workspace, and their own partition and personal files go. Refused, with
 * nothing changed, while they're the last owner of a shared space, which
 * they hand over or delete first. Their sign-in is deleted after, by the
 * app (AuthSession.deleteAccount).
 */
export async function deleteAccount(userId: string): Promise<void> {
  const items = await queryByPk(userPk(userId));
  const spaces = await directSpaces(userId, items);
  for (const scope of spaces) {
    const member = await getItem(scope.pk, sortKeys.member.for(userId));
    if (member?.role === "owner") await assertAnotherOwnerRemains(scope, userId);
  }
  for (const scope of spaces) await removeMember(scope, userId);

  const remaining = await queryByPk(userPk(userId));
  await deleteStoredFiles(remaining);
  await Promise.all(remaining.map((item) => deleteItem(item.pk, item.sk)));
  audit("account.deleted", { userId, items: remaining.length });
}

import { toRole } from "life-dashboard-shared-types";
import { invitedPersonId } from "life-dashboard-task-rules";
import { TableItem, deleteItem, getItem, putItem, queryByPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, conflict } from "../http/errors";
import type { Account } from "../auth/account";
import { assertWorkspaceDesks, limitToDesks, workspaceDeskIds } from "./desk-access";
import { sendEmail } from "./mailer";
import { join, limitToProjects } from "./members";
import type { ProjectRole } from "./project-roles";
import { type Scope, scopeOf } from "./scopes";
import { handOverTaskPeople } from "./task-people";
import { workspaceProjectIds } from "./workspace-projects";

/**
 * Inviting someone by email (COLLABORATION.md, Joining): the invite is
 * kept twice, in the Project's or Workspace's partition for its owners to
 * see and withdraw, and under the email, so whoever signs in with that
 * email, now or later, joins it without opening anything.
 */

/** The partition holding the invites sent to one email. */
export function invitedEmailPk(email: string): string {
  return `INVITED_EMAIL#${email}`;
}

const scopeSk = (scope: Scope) => `${scope.kind}#${scope.id}`;

/** The longest an email address can be (RFC 5321). */
const EMAIL_MAX = 254;

/**
 * A trimmed, lower-cased email: one @, something before it, and a domain
 * with a dot that doesn't start or end it, all without spaces. Checked by
 * hand rather than with a regular expression, which could take very long
 * on some long inputs (CodeQL js/polynomial-redos).
 */
export function normalizedEmail(email: unknown): string {
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  const [local, domain, ...extra] = normalized.split("@");
  const dot = domain?.lastIndexOf(".") ?? -1;
  const valid = normalized.length <= EMAIL_MAX && extra.length === 0 && !!local && !!domain && dot > 0 && dot < domain.length - 1 && !/\s/.test(normalized);
  if (!valid) throw badRequest("Enter an email address");
  return normalized;
}

function toEmailInvite(item: TableItem) {
  return {
    email: item.email as string,
    role: toRole(item.role) as ProjectRole,
    invitedBy: item.invitedBy as string,
    invitedAt: item.invitedAt as string,
    emailed: item.emailed === true,
    /** For a Workspace, the only Projects they'll get; null for all. */
    projectIds: (item.projectIds as string[] | undefined) ?? null,
    /** For a Workspace, the only desks they'll see; null for all. */
    deskIds: (item.deskIds as string[] | undefined) ?? null,
  };
}

export type EmailInvite = ReturnType<typeof toEmailInvite>;

export async function listEmailInvites(scope: Scope): Promise<EmailInvite[]> {
  return (await queryByPk(scope.pk, sortKeys.emailInvite.prefix)).map(toEmailInvite);
}

interface InviteEmail {
  email: string;
  spaceName: string;
  inviter: Account;
  webOrigin: string | undefined;
}

function inviteMessage({ email, spaceName, inviter, webOrigin }: InviteEmail) {
  const who = inviter.displayName ?? inviter.email;
  const link = webOrigin ?? "What's Next";
  const steps = `Open ${link} and sign in, or create an account, with ${email}. ${spaceName} will be there.`;
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return {
    subject: `${who} added you to ${spaceName} on What's Next`,
    text: `${who} added you to ${spaceName} on What's Next.\n\n${steps}\n`,
    html: `<p>${escape(who)} added you to <strong>${escape(spaceName)}</strong> on What's Next.</p>
<p>${webOrigin ? `<a href="${escape(webOrigin)}">Open What's Next</a> and sign in, or create an account,` : "Sign in to What's Next, or create an account,"} with ${escape(email)}. ${escape(spaceName)} will be there.</p>`,
  };
}

/**
 * Invites an email to a Project or Workspace and emails them. Inviting
 * again changes the role and sends the email again. Someone already on it
 * can't be invited.
 */
export async function inviteByEmail(
  scope: Scope,
  rawEmail: unknown,
  role: ProjectRole,
  inviterId: string,
  inviter: Account,
  projectIds: string[] | null = null,
  deskIds: string[] | null = null,
): Promise<EmailInvite> {
  const email = normalizedEmail(rawEmail);
  if (projectIds !== null) await assertLimitable(scope, role, projectIds);
  if (deskIds !== null) {
    if (scope.kind !== "workspace") throw badRequest("Only a Workspace invite can name desks");
    if (role === "owner") throw badRequest("A Workspace owner has all its desks");
  }
  const only = {
    ...(projectIds !== null && { projectIds: [...new Set(projectIds)] }),
    ...(deskIds !== null && { deskIds: await assertWorkspaceDesks(scope.id, deskIds) }),
  };
  const members = await queryByPk(scope.pk, sortKeys.member.prefix);
  if (members.some((member) => typeof member.email === "string" && member.email.toLowerCase() === email)) {
    throw conflict(`${email} is already on this ${scope.label}`);
  }
  const metadata = await getItem(scope.pk, METADATA_SK);
  const invitedAt = new Date().toISOString();
  await putItem({ pk: invitedEmailPk(email), sk: scopeSk(scope), type: "INVITED_EMAIL", scopeKind: scope.kind, scopeId: scope.id, role, invitedBy: inviterId, invitedAt, ...only });
  const emailed = await sendEmail({ to: email, ...inviteMessage({ email, spaceName: (metadata?.name as string) ?? `this ${scope.label}`, inviter, webOrigin: process.env.WEB_ORIGIN }) });
  const item = { pk: scope.pk, sk: sortKeys.emailInvite.for(email), type: "EMAIL_INVITE", email, role, invitedBy: inviterId, invitedAt, emailed, ...only };
  await putItem(item);
  return toEmailInvite(item);
}

/** Only a Workspace's people can be limited to some of its Projects, and never its owners. */
async function assertLimitable(scope: Scope, role: ProjectRole, projectIds: unknown): Promise<void> {
  if (scope.kind !== "workspace") throw badRequest("Only a Workspace invite can name Projects");
  if (role === "owner") throw badRequest("A Workspace owner has all its Projects");
  const inWorkspace = await workspaceProjectIds(scope.id);
  if (!Array.isArray(projectIds) || projectIds.some((id) => typeof id !== "string" || !inWorkspace.includes(id))) throw badRequest("projectIds must be Projects in this Workspace");
}

/** Withdraws an invite; tasks waiting for that person lose them (as Lead or Involved). */
export async function withdrawEmailInvite(scope: Scope, rawEmail: unknown): Promise<boolean> {
  const email = normalizedEmail(rawEmail);
  await deleteItem(invitedEmailPk(email), scopeSk(scope));
  const withdrawn = await deleteItem(scope.pk, sortKeys.emailInvite.for(email));
  if (withdrawn) await handOverInvitedTasks(scope, email, null);
  return withdrawn;
}

/**
 * Gives the tasks an invited email leads or is Involved in, in the
 * Projects the invite covered, to `userId` once they join, or to no one
 * when the invite is withdrawn (COLLABORATION.md, Task people).
 */
async function handOverInvitedTasks(scope: Scope, email: string, userId: string | null, onlyProjects?: string[]): Promise<void> {
  const projectIds = scope.kind === "project" ? [scope.id] : (onlyProjects ?? (await workspaceProjectIds(scope.id)));
  const to = { lead: userId, involved: userId };
  await Promise.all(projectIds.map((projectId) => handOverTaskPeople(projectId, invitedPersonId(email), to)));
}

export interface Claimed {
  kind: Scope["kind"];
  id: string;
  name: string;
  role: ProjectRole;
}

/**
 * Joins the caller to everything their verified email was invited to,
 * and clears those invites. The app calls this after every sign-in.
 */
export async function claimEmailInvites(userId: string, account: Account): Promise<Claimed[]> {
  if (!account.emailVerified || !account.email) return [];
  const email = account.email.toLowerCase();
  const claimed: Claimed[] = [];
  for (const invite of await queryByPk(invitedEmailPk(email))) {
    const scope = scopeOf(invite.scopeKind as Scope["kind"], invite.scopeId as string);
    const metadata = await getItem(scope.pk, METADATA_SK);
    if (metadata) {
      const existing = await getItem(scope.pk, sortKeys.member.for(userId));
      const role = await join(scope, userId, account, toRole(invite.role) as ProjectRole, "email");
      // Projects that left the Workspace since the invite are dropped from their list.
      if (!existing && invite.projectIds) {
        const stillThere = await workspaceProjectIds(scope.id);
        await limitToProjects(scope.id, userId, (invite.projectIds as string[]).filter((id) => stillThere.includes(id)));
      }
      // So are desks deleted since.
      if (!existing && invite.deskIds) {
        const stillThere = await workspaceDeskIds(scope.id);
        await limitToDesks(scope.id, userId, (invite.deskIds as string[]).filter((id) => stillThere.includes(id)));
      }
      // Tasks already given to them while invited are theirs now.
      await handOverInvitedTasks(scope, email, userId, invite.projectIds as string[] | undefined);
      claimed.push({ kind: scope.kind, id: scope.id, name: metadata.name as string, role });
    }
    await deleteItem(invite.pk, invite.sk);
    await deleteItem(scope.pk, sortKeys.emailInvite.for(email));
  }
  return claimed;
}

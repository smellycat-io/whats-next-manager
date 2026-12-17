import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, gone, notFound } from "../http/errors";
import { type ProjectRole, toRole } from "life-dashboard-shared-types";
import { type Scope, scopeOf } from "./scopes";

/** A link never makes someone an owner or Manager (COLLABORATION.md, Joining; PERMISSIONS.md). */
export const INVITE_LINK_ROLES = ["staff", "partner", "finance", "viewer"] as const satisfies readonly ProjectRole[];
export type InviteLinkRole = (typeof INVITE_LINK_ROLES)[number];

const SCOPE_KINDS: readonly string[] = ["project", "workspace"] satisfies Scope["kind"][];

/** `<project|workspace>:<id>:<linkId>`, carried in the link's URL fragment. */
function tokenFor(scope: Scope, linkId: string): string {
  return `${scope.kind}:${scope.id}:${linkId}`;
}

function isExpired(link: TableItem, now = new Date()): boolean {
  return typeof link.expiresAt === "string" && new Date(link.expiresAt) <= now;
}

function toInviteLink(scope: Scope, item: TableItem) {
  const linkId = sortKeys.inviteLink.idOf(item);
  return {
    id: linkId,
    token: tokenFor(scope, linkId),
    role: toRole(item.role) as InviteLinkRole,
    createdBy: item.createdBy,
    createdAt: item.createdAt,
    expiresAt: item.expiresAt ?? null,
    expired: isExpired(item),
  };
}

/** Rejects an expiry that isn't a date and time still to come. */
export function assertValidExpiry(expiresAt: unknown): void {
  if (expiresAt === undefined || expiresAt === null) return;
  const time = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  if (Number.isNaN(time)) throw badRequest("expiresAt must be an ISO 8601 date and time");
  if (time <= Date.now()) throw badRequest("expiresAt must be in the future");
}

export async function createInviteLink(scope: Scope, role: InviteLinkRole, expiresAt: string | null, createdBy: string) {
  const item: TableItem = {
    pk: scope.pk,
    sk: sortKeys.inviteLink.for(randomUUID()),
    type: "INVITE_LINK",
    role,
    createdBy,
    createdAt: new Date().toISOString(),
    expiresAt: expiresAt ?? undefined,
  };
  await putItem(item);
  return toInviteLink(scope, item);
}

export async function listInviteLinks(scope: Scope) {
  const items = await queryByPk(scope.pk, sortKeys.inviteLink.prefix);
  return items.map((item) => toInviteLink(scope, item));
}

/** Revoking deletes the link; people who already joined through it stay. */
export async function revokeInviteLink(scope: Scope, linkId: string): Promise<boolean> {
  return deleteItem(scope.pk, sortKeys.inviteLink.for(linkId));
}

export interface UsableInviteLink {
  scope: Scope;
  /** The Project's or Workspace's METADATA record. */
  metadata: TableItem;
  role: InviteLinkRole;
}

/**
 * The Project or Workspace and role a link token opens, if the link still
 * works. Unknown, malformed and revoked links are all 404, so a guessed
 * token reveals nothing; an expired one is 410, so the app can say so.
 */
export async function usableInviteLink(token: unknown): Promise<UsableInviteLink> {
  const [kind, id, linkId, ...rest] = typeof token === "string" ? token.split(":") : [];
  if (!SCOPE_KINDS.includes(kind) || !id || !linkId || rest.length > 0) throw notFound("Invite link");

  const scope = scopeOf(kind as Scope["kind"], id);
  const [link, metadata] = await Promise.all([getItem(scope.pk, sortKeys.inviteLink.for(linkId)), getItem(scope.pk, METADATA_SK)]);
  if (!link || !metadata) throw notFound("Invite link");
  if (isExpired(link)) throw gone("This invite link has expired");
  return { scope, metadata, role: toRole(link.role) as InviteLinkRole };
}

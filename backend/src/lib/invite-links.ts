import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, projectPk, putItem, queryByPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, gone, notFound } from "../http/errors";
import type { ProjectRole } from "./project-roles";

/** A link never makes someone an owner (COLLABORATION.md, Joining). */
export const INVITE_LINK_ROLES = ["member", "viewer"] as const satisfies readonly ProjectRole[];
export type InviteLinkRole = (typeof INVITE_LINK_ROLES)[number];

// Tokens name their scope, so Workspace links can share the format later.
const PROJECT_SCOPE = "project";

/** `project:<projectId>:<linkId>`, carried in the link's URL fragment. */
function tokenFor(projectId: string, linkId: string): string {
  return `${PROJECT_SCOPE}:${projectId}:${linkId}`;
}

function isExpired(link: TableItem, now = new Date()): boolean {
  return typeof link.expiresAt === "string" && new Date(link.expiresAt) <= now;
}

function toInviteLink(projectId: string, item: TableItem) {
  const linkId = sortKeys.inviteLink.idOf(item);
  return {
    id: linkId,
    token: tokenFor(projectId, linkId),
    role: item.role as InviteLinkRole,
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

export async function createInviteLink(projectId: string, role: InviteLinkRole, expiresAt: string | null, createdBy: string) {
  const item: TableItem = {
    pk: projectPk(projectId),
    sk: sortKeys.inviteLink.for(randomUUID()),
    type: "INVITE_LINK",
    role,
    createdBy,
    createdAt: new Date().toISOString(),
    expiresAt: expiresAt ?? undefined,
  };
  await putItem(item);
  return toInviteLink(projectId, item);
}

export async function listInviteLinks(projectId: string) {
  const items = await queryByPk(projectPk(projectId), sortKeys.inviteLink.prefix);
  return items.map((item) => toInviteLink(projectId, item));
}

/** Revoking deletes the link; people who already joined through it stay. */
export async function revokeInviteLink(projectId: string, linkId: string): Promise<boolean> {
  return deleteItem(projectPk(projectId), sortKeys.inviteLink.for(linkId));
}

export interface UsableInviteLink {
  projectId: string;
  /** The Project's METADATA record. */
  project: TableItem;
  role: InviteLinkRole;
}

/**
 * The Project and role a link token opens, if the link still works.
 * Unknown, malformed and revoked links are all 404, so a guessed token
 * reveals nothing; an expired one is 410, so the app can say so.
 */
export async function usableInviteLink(token: unknown): Promise<UsableInviteLink> {
  const [scope, projectId, linkId, ...rest] = typeof token === "string" ? token.split(":") : [];
  if (scope !== PROJECT_SCOPE || !projectId || !linkId || rest.length > 0) throw notFound("Invite link");

  const pk = projectPk(projectId);
  const [link, metadata] = await Promise.all([getItem(pk, sortKeys.inviteLink.for(linkId)), getItem(pk, METADATA_SK)]);
  if (!link || !metadata) throw notFound("Invite link");
  if (isExpired(link)) throw gone("This invite link has expired");
  return { projectId, project: metadata, role: link.role as InviteLinkRole };
}

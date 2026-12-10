import { projectPk, workspacePk } from "../db/client";
import { SortKey, sortKeys } from "../db/keys";

/**
 * Something people are on with a role: a shared Project or a Workspace
 * (COLLABORATION.md). Members and invite links work the same on both, so
 * that code takes a Scope instead of a Project or Workspace id.
 */
export interface Scope {
  kind: "project" | "workspace";
  id: string;
  /** Its own partition. */
  pk: string;
  /** The user's reverse lookup of it, in their partition. */
  membership: SortKey;
  /** How errors name it. */
  label: "Project" | "Workspace";
}

export function projectScope(projectId: string): Scope {
  return { kind: "project", id: projectId, pk: projectPk(projectId), membership: sortKeys.projectMembership, label: "Project" };
}

export function workspaceScope(workspaceId: string): Scope {
  return { kind: "workspace", id: workspaceId, pk: workspacePk(workspaceId), membership: sortKeys.workspaceMembership, label: "Workspace" };
}

export function scopeOf(kind: Scope["kind"], id: string): Scope {
  return kind === "project" ? projectScope(id) : workspaceScope(id);
}

import type { ProjectMember, ProjectRole } from "life-dashboard-shared-types";

export const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: "Owner",
  member: "Member",
  viewer: "Viewer",
};

/** How a member is shown: their name, else their email, else a placeholder. */
export function memberName(member: ProjectMember): string {
  return member.displayName || member.email || "Someone";
}

/** Owners and members can be assigned tasks; viewers can't. */
export function canBeAssigned(member: ProjectMember): boolean {
  return member.role !== "viewer";
}

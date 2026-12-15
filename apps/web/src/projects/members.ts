import type { ProjectMember, ProjectRole } from "life-dashboard-shared-types";

export const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: "Owner",
  member: "Member",
  viewer: "Viewer",
};

/** Owners and members can be assigned tasks; viewers can't. */
export function canBeAssigned(member: ProjectMember): boolean {
  return member.role !== "viewer";
}

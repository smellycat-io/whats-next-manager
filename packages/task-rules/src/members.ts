import type { ProjectMember } from "life-dashboard-shared-types";

/** How a member is shown: their name, else their email, else a placeholder. */
export function memberName(member: ProjectMember): string {
  return member.displayName || member.email || "Someone";
}

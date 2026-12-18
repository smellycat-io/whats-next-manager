import type { ProjectMember } from "life-dashboard-shared-types";

/** How a member is shown: their name, else the part of their email before the @, else a placeholder. */
export function memberName(member: Pick<ProjectMember, "displayName" | "email">): string {
  return member.displayName || member.email?.split("@")[0] || "Someone";
}

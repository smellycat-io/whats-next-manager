import { type ProjectMember, type ProjectRole, can } from "life-dashboard-shared-types";

export const ROLE_LABELS: Record<ProjectRole | "none", string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
  finance: "Finance",
  partner: "Partner",
  viewer: "Viewer",
  none: "No access",
};

/** What each role is for, shown where roles are picked (PERMISSIONS.md). */
export const ROLE_HINTS: Record<ProjectRole, string> = {
  owner: "Everything, including the budget, people and settings",
  manager: "Everything but the budget; invites people",
  staff: "The team: tasks, documents and the tracker, not the budget",
  finance: "The budget and task costs; sees the rest",
  partner: "Works on tasks; sees everything but the budget",
  viewer: "Sees everything but the budget",
};

/** A role choice in People: a role, no access, or back to their Workspace role. */
export type RoleChoice = ProjectRole | "none" | "workspace";

/** What confirming a role change will do, in a sentence (PERMISSIONS.md); `name` is null for your own. */
export function roleChangeSummary(name: string | null, choice: RoleChoice, workspaceRole: ProjectRole | null | undefined): string {
  const [who, their, they, becomes, goes] = name ? [name, "their", "they", "becomes", "goes"] : ["You", "your", "you", "become", "go"];
  if (choice === "none") return `${who} will have no access here, though ${they} stay on the Workspace.`;
  const what = (role: ProjectRole) => `${ROLE_LABELS[role]}: ${ROLE_HINTS[role].toLowerCase()}.`;
  if (choice === "workspace") return workspaceRole ? `${who} ${goes} back to ${their} Workspace role, ${what(workspaceRole)}` : `${who} ${goes} back to ${their} Workspace role.`;
  return `${who} ${becomes} ${what(choice)}`;
}

/** Who can be given tasks: anyone whose role can work on them. */
export function canBeAssigned(member: ProjectMember): boolean {
  return member.role !== "none" && can(member.role, "tasks", "edit");
}

/** The roles someone can give: Managers never make owners. */
export function rolesGivenBy(callerRole: ProjectRole | null): ProjectRole[] {
  const all: ProjectRole[] = ["staff", "partner", "finance", "viewer", "manager", "owner"];
  return callerRole === "owner" ? all : all.filter((role) => role !== "owner");
}

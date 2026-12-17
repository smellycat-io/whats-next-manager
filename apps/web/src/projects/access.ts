import { type ProjectRole, type Section, can } from "life-dashboard-shared-types";

/** What someone can do in a space, by section (PERMISSIONS.md): may("budget", "view"). */
export type Access = (section: Section, level: "view" | "edit") => boolean;

/** Access for a role; a personal space (no role) is its owner's. */
export function accessFor(role: ProjectRole | null | undefined): Access {
  return (section, level) => can(role ?? "owner", section, level);
}

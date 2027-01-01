import { ROLE_ACCESS, SECTIONS, type AccessLevel, type JoinTarget, type ProjectRole, type Section } from "life-dashboard-shared-types";

/** The sections as a profile names them (PERMISSIONS.md, Sections). */
export const SECTION_LABELS: Record<Section, string> = {
  tasks: "Tasks",
  documents: "Documents",
  programs: "Programs",
  assets: "Assets",
  budget: "Budget",
  people: "People",
  projects: "Projects",
  manager: "AI manager",
  chat: "Chat",
  settings: "Settings",
  sprints: "Sprint goals",
  epics: "Epics",
};

// Where a section's levels read better than "Can change" and "Can see".
const LEVEL_WORDS: Partial<Record<Section, Partial<Record<AccessLevel, string>>>> = {
  people: { edit: "Can invite and manage", view: "Can see who's on it" },
  projects: { edit: "Can make Projects", view: "Can't make Projects" },
  manager: { edit: "Can ask it", none: "Can't ask it" },
  chat: { edit: "Can post", view: "Can read" },
  settings: { edit: "Can rename and delete it", view: "Can't change them" },
  sprints: { edit: "Can set them", view: "Can see them" },
  epics: { edit: "Can make and change them", view: "Can see them" },
};
const DEFAULT_WORDS: Record<AccessLevel, string> = { edit: "Can change", view: "Can see", none: "No access" };

/** What a role allows, section by section, in words: [{ section, label, level, words }]. */
export function roleAllows(role: ProjectRole): { section: Section; label: string; level: AccessLevel; words: string }[] {
  return SECTIONS.map((section) => {
    const level = ROLE_ACCESS[role][section];
    return { section, label: SECTION_LABELS[section], level, words: LEVEL_WORDS[section]?.[level] ?? DEFAULT_WORDS[level] };
  });
}

/** How a join target reads on a profile: "Beta (Project)" or "Banking desk · Alpha". */
export function joinTargetLabel(target: JoinTarget): string {
  return target.kind === "project" ? `${target.name} (Project)` : `${target.name} desk · ${target.spaceName}`;
}

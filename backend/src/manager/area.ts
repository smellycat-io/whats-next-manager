import { TaskDirectory } from "life-dashboard-task-rules";
import type { Area, Project, Workspace } from "life-dashboard-shared-types";
import { queryByPk, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { activeAreas, filedUnder } from "../lib/areas";
import { type ProjectRole, can } from "../lib/project-roles";
import { listSharedProjects } from "../lib/shared-projects";
import { listWorkspaces } from "../lib/workspaces";

/**
 * An Area's manager (AREAS.md, Dashboard): it works in the Area and in
 * what's filed under it, as Home's manager works across everything. It
 * reaches a filed shared space only where the person's role includes the
 * manager (not Partner or Viewer), and changes there ask first.
 */

export const AREA_INSTRUCTIONS = `This is one of the person's life Areas: private to them. Besides the Area's own documents and tasks, you can work in the projects and Workspaces filed under it, listed in the context with the ids the tools take.
- The tools work in the Area itself unless you name a space: "project:<id>" or "workspace:<id>" from the filed list. Call open_space to see what a space holds before changing it.
- If notes need a new project here (a new court case, say), add_personal_project makes one filed under this Area.
- Keep anything personal in the Area's own documents; put only what belongs to a shared space into it.
- The person approves changes in shared Workspaces and Projects, and new projects, before they happen. A tool tells you when something is waiting; carry on as if it will happen.
- Say at the end what you did and what's waiting for their OK.`;

/** A space filed under an Area that its manager reaches. */
export interface Reached {
  kind: "project" | "workspace";
  id: string;
  name: string;
  /** Their role there; their own projects are theirs as owner. */
  role: ProjectRole;
}

/** What's filed under the Area that its manager reaches: Workspaces (with the Projects listed under them) and projects, by the sidebar's rules (`TaskDirectory.filedInArea`). */
export async function areaReach(userId: string, areaId: string): Promise<Reached[]> {
  const [areas, personal, shared, workspaces] = await Promise.all([activeAreas(userId), queryByPk(userPk(userId), sortKeys.project.prefix), listSharedProjects(userId), listWorkspaces(userId)]);
  const directory = new TaskDirectory({
    areas: areas.map((area) => ({ id: sortKeys.area.idOf(area), name: area.name }) as Area),
    projects: [
      ...personal.map((project) => ({ id: sortKeys.project.idOf(project), name: project.name, areaIds: filedUnder(project), shared: false, role: null, workspaceId: null }) as Project),
      ...(shared as Project[]),
    ],
    workspaces: workspaces as Workspace[],
  });
  const filed = directory.filedInArea(areaId);
  const reached: Reached[] = [
    ...filed.workspaces.flatMap((workspace) => [
      { kind: "workspace" as const, id: workspace.id, name: workspace.name, role: workspace.role },
      ...directory.projectsListedInWorkspace(workspace.id).map((project) => reachedProject(project)),
    ]),
    ...filed.projects.map((project) => reachedProject(project)),
  ];
  return reached.filter((each) => can(each.role, "manager", "view"));
}

const reachedProject = (project: Project): Reached => ({ kind: "project", id: project.id, name: project.name, role: project.role ?? "owner" });

/** The context's list of what the Area's manager reaches. */
export function reachSection(reached: Reached[]): string[] {
  if (!reached.length) return ["## Filed under this Area", "Nothing the manager can reach."];
  return ["## Filed under this Area (you can work in these)", ...reached.map((each) => `- ${each.name} [${each.kind === "workspace" ? "Workspace" : "project"}, ${each.role}]: ${each.kind}:${each.id}`)];
}

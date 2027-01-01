import { type TableItem, getItem, projectPk, queryByPk, workspacePk } from "../db/client";
import { sortKeys } from "../db/keys";
import type { Space } from "./spaces";
import { projectRole } from "./project-roles";
import { callerDay } from "../http/local-day";
import { withPlaces } from "./task-places";
import { workspaceProjectIds } from "./workspace-projects";
import { queryTasks } from "./task-items";

export type ProjectRef = { id: string; name: string };

/**
 * A Workspace's Projects that every one of `seenBy` reaches, by id and
 * name: someone may be limited to some of them (COLLABORATION.md).
 */
export async function workspaceProjects(workspaceId: string, seenBy: readonly string[]): Promise<ProjectRef[]> {
  const all = await Promise.all(
    (await workspaceProjectIds(workspaceId)).map(async (id) => ({ id, name: ((await getItem(workspacePk(workspaceId), sortKeys.project.for(id)))?.name as string) ?? id })),
  );
  const seen = await Promise.all(all.map(async (project) => (await Promise.all(seenBy.map((userId) => projectRole(project.id, userId)))).every(Boolean)));
  return all.filter((_project, index) => seen[index]);
}

/**
 * A space's tasks, as they read on `today` (LIST.md), done ones included, with the Project each is in for a
 * Workspace (whose tasks are all in its Projects, so the caller names
 * which, from `workspaceProjects`). Home has all the
 * person's own; an Area those tagged with it, or untagged in a project
 * tagged with it.
 */
export async function spaceTasks(space: Space, projects: ProjectRef[], today = callerDay()): Promise<{ task: TableItem; project?: string; projectId?: string }[]> {
  const found = await storedSpaceTasks(space, projects);
  const placed = await withPlaces(found.map(({ task }) => task), today);
  return found.map((entry, index) => ({ ...entry, task: placed[index] }));
}

async function storedSpaceTasks(space: Space, projects: ProjectRef[]): Promise<{ task: TableItem; project?: string; projectId?: string }[]> {
  if (space.kind === "workspace") {
    const perProject = await Promise.all(
      projects.map(async (project) => (await queryTasks(projectPk(project.id))).map((task) => ({ task, project: project.name, projectId: project.id }))),
    );
    return perProject.flat();
  }
  const tasks = await queryTasks(space.pk);
  if (!space.ownerId || space.kind === "home") return tasks.map((task) => ({ task }));
  if (space.kind === "project") return tasks.filter((task) => task.projectId === space.id).map((task) => ({ task }));
  const projectAreas = new Map((await queryByPk(space.pk, sortKeys.project.prefix)).map((project) => [sortKeys.project.idOf(project), (project.areaIds as string[] | undefined) ?? []]));
  return tasks
    .filter((task) => {
      const own = (task.areaIds as string[] | undefined) ?? [];
      const effective = own.length > 0 ? own : (projectAreas.get(task.projectId as string) ?? []);
      return effective.includes(space.id);
    })
    .map((task) => ({ task }));
}

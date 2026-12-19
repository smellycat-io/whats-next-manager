import { type TableItem, getItem, projectPk, queryByPk, workspacePk } from "../db/client";
import { sortKeys } from "../db/keys";
import type { Space } from "./spaces";
import { workspaceProjectIds } from "./workspace-projects";

/** A Workspace's Projects, by id and name. */
export async function workspaceProjects(workspaceId: string): Promise<{ id: string; name: string }[]> {
  return Promise.all(
    (await workspaceProjectIds(workspaceId)).map(async (id) => ({ id, name: ((await getItem(workspacePk(workspaceId), sortKeys.project.for(id)))?.name as string) ?? id })),
  );
}

/**
 * A space's tasks, done ones included, with the Project each is in for a
 * Workspace (whose tasks are all in its Projects). Home has all the
 * person's own; an Area those tagged with it, or untagged in a project
 * tagged with it.
 */
export async function spaceTasks(space: Space, projects?: { id: string; name: string }[]): Promise<{ task: TableItem; project?: string }[]> {
  if (space.kind === "workspace") {
    const perProject = await Promise.all(
      (projects ?? (await workspaceProjects(space.id))).map(async (project) => (await queryByPk(projectPk(project.id), sortKeys.task.prefix)).map((task) => ({ task, project: project.name }))),
    );
    return perProject.flat();
  }
  const tasks = await queryByPk(space.pk, sortKeys.task.prefix);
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

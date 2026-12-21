import { type Desk, type DriveItem, type Task, can } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

/**
 * How both apps show desks (DESKS.md): each desk's tasks and reports, and
 * who may change them.
 */

export type DeskSpace = Desk["space"];

/** The desk's tasks the person sees, open ones first, then by name. */
export function deskTasks(desk: Pick<Desk, "id">, tasks: Task[]): Task[] {
  return tasks.filter((task) => task.deskId === desk.id).sort((a, b) => Number(a.completed) - Number(b.completed) || a.name.localeCompare(b.name));
}

/** Its reports: the notes in its folder under Documents › Desks, newest first. */
export function deskReports(desk: Pick<Desk, "folderId">, items: DriveItem[]): DriveItem[] {
  if (!desk.folderId) return [];
  return items.filter((item) => item.kind === "note" && item.parentId === desk.folderId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** "3 open tasks", for a desk's card. */
export function openTasksLine(desk: Pick<Desk, "openTasks">): string {
  return `${desk.openTasks} open task${desk.openTasks === 1 ? "" : "s"}`;
}

/**
 * Whether the person may make desks here and rename, edit or delete them:
 * on a personal project its owner, on a shared one owners and managers
 * (`settings:edit`), since what a desk covers steers its manager.
 */
export function mayEditDesks(space: DeskSpace, directory: TaskDirectory): boolean {
  const shared = space.kind === "workspace" ? directory.workspace(space.id) : directory.project(space.id);
  if (!shared) return false;
  return can("shared" in shared && !shared.shared ? "owner" : shared.role, "settings", "edit");
}

/** Desks' names by id, for the tasks on a page (DESKS.md, List and Kanban). */
export type DeskNames = ReadonlyMap<string, string>;
export const NO_DESKS: DeskNames = new Map();

export function deskNamesOf(desks: Pick<Desk, "id" | "name">[]): DeskNames {
  return new Map(desks.map((desk) => [desk.id, desk.name]));
}

/** The task's desk's name, if it's on one the page knows. */
export function deskName(task: Pick<Task, "deskId">, desks: DeskNames): string | null {
  return (task.deskId && desks.get(task.deskId)) || null;
}

/**
 * Whose desks a task can be on: its project's, and a shared project's
 * Workspace's.
 */
export function deskSpacesOfProject(projectId: string | null | undefined, directory: TaskDirectory): DeskSpace[] {
  if (!projectId) return [];
  const workspaceId = directory.project(projectId)?.workspaceId;
  return [{ kind: "project", id: projectId }, ...(workspaceId ? [{ kind: "workspace" as const, id: workspaceId }] : [])];
}

/**
 * Whose desks a page's tasks can be on: a project's and its Workspace's,
 * or a Workspace's and its Projects'.
 */
export function deskSpacesOfPage(space: DeskSpace, directory: TaskDirectory): DeskSpace[] {
  if (space.kind === "project") return deskSpacesOfProject(space.id, directory);
  return [space, ...directory.projectsInWorkspace(space.id).map(({ id }) => ({ kind: "project" as const, id }))];
}

/** The page's own desks, for Show: a Workspace's desks don't show on its Projects' pages, nor theirs on its. */
export function ownDesks<T extends Pick<Desk, "space">>(desks: T[], space: DeskSpace): T[] {
  return desks.filter((desk) => desk.space.kind === space.kind && desk.space.id === space.id);
}

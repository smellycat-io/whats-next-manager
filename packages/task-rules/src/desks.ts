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

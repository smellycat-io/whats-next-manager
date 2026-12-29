import { type Desk, type DeskReport, type DriveItem, type Project, type Section, type Task, can } from "life-dashboard-shared-types";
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

/** "3 open tasks · 1 open question", for a desk's card: its open questions are its gaps not yet handled. */
export function openTasksLine(desk: Pick<Desk, "openTasks" | "openQuestions">): string {
  const questions = desk.openQuestions ? ` · ${desk.openQuestions} open question${desk.openQuestions === 1 ? "" : "s"}` : "";
  return `${desk.openTasks} open task${desk.openTasks === 1 ? "" : "s"}${questions}`;
}

/**
 * What the person may do in a desk's space, by section (PERMISSIONS.md):
 * on a personal project, anything (its owner's); on a shared one, what
 * their role allows.
 */
export function mayInDeskSpace(space: DeskSpace, directory: TaskDirectory, section: Section, level: "view" | "edit"): boolean {
  const shared = space.kind === "workspace" ? directory.workspace(space.id) : directory.project(space.id);
  if (!shared) return false;
  return can("shared" in shared && !shared.shared ? "owner" : shared.role, section, level);
}

/**
 * Whether the person may make desks here and rename, edit or delete them:
 * owners and managers (`settings:edit`), since what a desk covers steers
 * its manager.
 */
export function mayEditDesks(space: DeskSpace, directory: TaskDirectory): boolean {
  return mayInDeskSpace(space, directory, "settings", "edit");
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

/** A Workspace's desks as People's picker lists them: a Project's desk says which Project, "Trust formation · MAF". */
export function deskChoices(desks: Pick<Desk, "id" | "name" | "space">[], directory: TaskDirectory): { id: string; name: string }[] {
  return desks.map((desk) => ({ id: desk.id, name: desk.space.kind === "project" ? `${desk.name} · ${directory.project(desk.space.id)?.name ?? "a Project"}` : desk.name }));
}

/** What a desk's manager reads, under its prompt (DESKS.md, The desk page). */
export function deskAbout(deskName: string, spaceName: string): string {
  return `Reads ${spaceName}'s Documents, its tracker, and its tasks with their notes. Reports go in Documents › Desks › ${deskName}.`;
}

/** The desk's space's name and, for a Project in one, its Workspace: for the header's breadcrumb. */
export function deskPlace(space: DeskSpace, directory: TaskDirectory): { spaceName: string; workspace: { id: string; name: string } | undefined } {
  const project = space.kind === "project" ? directory.project(space.id) : undefined;
  const workspace = space.kind === "workspace" ? directory.workspace(space.id) : project?.workspaceId ? directory.workspace(project.workspaceId) : undefined;
  return { spaceName: project?.name ?? workspace?.name ?? "", workspace: space.kind === "project" ? workspace : undefined };
}

/** Where Add a task on a desk can put a task: its project, or a Workspace's Projects the person adds tasks to. */
export function deskTaskProjects(space: DeskSpace, directory: TaskDirectory): Project[] {
  const addsTasks = (project: Project) => !project.shared || can(project.role ?? "owner", "tasks", "edit");
  if (space.kind === "workspace") return directory.projectsInWorkspace(space.id).filter(addsTasks);
  const project = directory.project(space.id);
  return project && addsTasks(project) ? [project] : [];
}

/** The page's own desks, for Show: a Workspace's desks don't show on its Projects' pages, nor theirs on its. */
export function ownDesks<T extends Pick<Desk, "space">>(desks: T[], space: DeskSpace): T[] {
  return desks.filter((desk) => desk.space.kind === space.kind && desk.space.id === space.id);
}

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** A report's footer (DESKS.md, The desk page): "Sources: 4 MAF documents, 2 tasks · Cost: 3 AI jobs". */
export function reportFooter(report: DeskReport, spaceName: string): string {
  const of = (kind: DeskReport["sources"][number]["kind"]) => report.sources.filter((source) => source.kind === kind).length;
  const sources =
    [of("document") && counted(of("document"), `${spaceName} document`), of("task") && counted(of("task"), "task"), of("web") && counted(of("web"), "web page")]
      .filter(Boolean)
      .join(", ") || "none listed";
  return `Sources: ${sources} · Cost: ${report.jobsUsed ? counted(report.jobsUsed, "AI job") : "no AI jobs"}`;
}

/** The web page a summary point came from, when it came from one. */
export function webPage(sourceId: string | null, report: DeskReport): { url: string; title: string } | null {
  const page = report.sources.find((source) => source.kind === "web" && source.id === sourceId);
  return page ? { url: page.id, title: page.title ?? page.id } : null;
}

/** What a summary point came from, by name: a document in the space, or a task. */
export function sourceName(sourceId: string | null, documents: Pick<DriveItem, "id" | "name">[], tasks: Pick<Task, "id" | "name">[]): string | null {
  if (!sourceId) return null;
  return documents.find((item) => item.id === sourceId)?.name ?? tasks.find((task) => task.id === sourceId)?.name ?? null;
}

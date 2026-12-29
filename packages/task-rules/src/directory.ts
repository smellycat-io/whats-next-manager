import { type Area, type PriorityLevel, type Project, type ProjectMember, type Section, type Task, type Workspace, can } from "life-dashboard-shared-types";
import { memberName } from "./members";

/** What a TaskDirectory knows; leave out what a caller doesn't need. */
export interface DirectoryContents {
  areas?: Area[];
  projects?: Project[];
  levels?: PriorityLevel[];
  /** Each shared Project's people, by project id. */
  members?: ReadonlyMap<string, ProjectMember[]>;
  workspaces?: Workspace[];
}

/**
 * Looks up the names and ladder positions a task's ids point at, who is
 * on each shared Project, the user's Workspaces, and lists the choices for
 * filing a task.
 */
export class TaskDirectory {
  private readonly areas: Map<string, Area>;
  private readonly projects: Map<string, Project>;
  private readonly levels: Map<string, PriorityLevel>;
  private readonly members: ReadonlyMap<string, ProjectMember[]>;
  private readonly workspaces: Map<string, Workspace>;

  constructor({ areas = [], projects = [], levels = [], members = new Map(), workspaces = [] }: DirectoryContents) {
    this.areas = new Map(areas.map((area) => [area.id, area]));
    this.projects = new Map(projects.map((project) => [project.id, project]));
    this.levels = new Map(levels.map((level) => [level.id, level]));
    this.members = members;
    this.workspaces = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  }

  static empty(): TaskDirectory {
    return new TaskDirectory({});
  }

  private contents(): Required<DirectoryContents> {
    return {
      areas: [...this.areas.values()],
      projects: [...this.projects.values()],
      levels: [...this.levels.values()],
      members: this.members,
      workspaces: [...this.workspaces.values()],
    };
  }

  /** A copy that also knows a just-created Area, or an Area's latest version. */
  withArea(area: Area): TaskDirectory {
    const contents = this.contents();
    return new TaskDirectory({ ...contents, areas: [...contents.areas, area] });
  }

  /** A copy that also knows a just-created project, or a project's latest version. */
  withProject(project: Project): TaskDirectory {
    const contents = this.contents();
    return new TaskDirectory({ ...contents, projects: [...contents.projects, project] });
  }

  /** A copy that also knows a just-created Workspace, or a Workspace's latest version. */
  withWorkspace(workspace: Workspace): TaskDirectory {
    const contents = this.contents();
    return new TaskDirectory({ ...contents, workspaces: [...contents.workspaces, workspace] });
  }

  workspacesByName(): Workspace[] {
    return byName([...this.workspaces.values()]);
  }

  /** The Workspaces the user can add Projects to: those they're a member or owner of. */
  workspacesToAddTo(): Workspace[] {
    return this.workspacesByName().filter((workspace) => can(workspace.role, "projects", "edit"));
  }

  workspace(id: string): Workspace | undefined {
    return this.workspaces.get(id);
  }

  /** The shared Projects in a Workspace, by name. */
  projectsInWorkspace(workspaceId: string): Project[] {
    return this.projectsByName().filter((project) => project.workspaceId === workspaceId);
  }

  areasByName(): Area[] {
    return byName([...this.areas.values()]);
  }

  projectsByName(): Project[] {
    return byName([...this.projects.values()]);
  }

  /** The projects a personal task can be filed under; a shared Project's tasks are added on its own page. */
  personalProjectsByName(): Project[] {
    return this.projectsByName().filter((project) => !project.shared);
  }

  /** The shared Project a task lives in, if it's in one. */
  sharedProjectOf(task: Pick<Task, "projectId">): Project | undefined {
    const project = task.projectId ? this.projects.get(task.projectId) : undefined;
    return project?.shared ? project : undefined;
  }

  /** Whether the user's role over a task's Project allows `level` on a section (PERMISSIONS.md); their own tasks allow everything. */
  may(task: Pick<Task, "projectId">, section: Section, level: "view" | "edit"): boolean {
    return can(this.sharedProjectOf(task)?.role ?? "owner", section, level);
  }

  /** Whether the user can change a task. */
  canEdit(task: Pick<Task, "projectId">): boolean {
    return this.may(task, "tasks", "edit");
  }

  /** Whether one task can wait on another: both personal, or both in the same shared Project. */
  canWaitOn(task: Pick<Task, "projectId">, other: Task): boolean {
    return this.sharedProjectOf(task)?.id === this.sharedProjectOf(other)?.id;
  }

  membersOf(projectId: string): ProjectMember[] {
    return this.members.get(projectId) ?? [];
  }

  /** Who a shared task is assigned to, by name; null when it's unassigned or they've left. */
  /** Who a shared task is assigned to: their name, "Unassigned", or null for a personal task. */
  assigneeName(task: Task): string | null {
    if (!task.projectId || !this.sharedProjectOf(task)) return null;
    if (!task.assignedToUserId) return "Unassigned";
    const assignee = this.membersOf(task.projectId).find((member) => member.userId === task.assignedToUserId);
    return assignee ? memberName(assignee) : null;
  }

  /** Most urgent first. */
  levelsByUrgency(): PriorityLevel[] {
    return [...this.levels.values()].sort((a, b) => a.order - b.order);
  }

  projectName(task: Task): string | null {
    return (task.projectId && this.projects.get(task.projectId)?.name) || null;
  }

  area(id: string): Area | undefined {
    return this.areas.get(id);
  }

  project(id: string): Project | undefined {
    return this.projects.get(id);
  }

  /**
   * The Areas a task is in (AREAS.md, Tasks): the Area its project is filed
   * under, directly or through its Workspace, then its own Area tags, which
   * add to it ("Fill in the FAFSA" in Divorce, also in My MBA).
   */
  effectiveAreaIds(task: Task): string[] {
    const inherited = this.inheritedAreaId(task);
    return [...new Set([...(inherited ? [inherited] : []), ...task.areaIds])];
  }

  /** The Area a task's project is filed under, directly or through its Workspace; none outside a project. */
  inheritedAreaId(task: Pick<Task, "projectId">): string | undefined {
    const project = task.projectId ? this.projects.get(task.projectId) : undefined;
    if (!project) return undefined;
    return this.knownArea(project.areaIds) ?? this.workspaceAreaId(project.workspaceId);
  }

  // ---- Filing projects and Workspaces under Areas (AREAS.md, Filing) ----

  /** The known Area among a project's or Workspace's areaIds: one at most. */
  private knownArea(areaIds: string[] | undefined): string | undefined {
    const id = areaIds?.[0];
    return id && this.areas.has(id) ? id : undefined;
  }

  private workspaceAreaId(workspaceId: string | null | undefined): string | undefined {
    return workspaceId ? this.knownArea(this.workspaces.get(workspaceId)?.areaIds) : undefined;
  }

  /**
   * Whether a project is listed under an Area of its own rather than with
   * its Workspace: it's filed under an Area, and not the one its Workspace
   * is filed under (where it shows anyway, with the Workspace).
   */
  private filedApart(project: Project): string | undefined {
    const own = this.knownArea(project.areaIds);
    return own && own !== this.workspaceAreaId(project.workspaceId) ? own : undefined;
  }

  /** What's filed under an Area, by name: the Workspaces, then the projects listed there in their own right. */
  filedInArea(areaId: string): { workspaces: Workspace[]; projects: Project[] } {
    return {
      workspaces: this.workspacesByName().filter((workspace) => this.knownArea(workspace.areaIds) === areaId),
      projects: this.projectsByName().filter((project) => this.filedApart(project) === areaId),
    };
  }

  /** The Workspaces filed under no Area, for the sidebar's Workspaces section. */
  unfiledWorkspaces(): Workspace[] {
    return this.workspacesByName().filter((workspace) => !this.knownArea(workspace.areaIds));
  }

  /** The projects outside any Workspace and filed under no Area, for the sidebar's Projects section. */
  unfiledProjects(): Project[] {
    return this.projectsByName().filter((project) => !project.workspaceId && !this.knownArea(project.areaIds));
  }

  /** A Workspace's Projects as the sidebar nests them: all but those filed under an Area of their own. */
  projectsListedInWorkspace(workspaceId: string): Project[] {
    return this.projectsInWorkspace(workspaceId).filter((project) => !this.filedApart(project));
  }

  areaNames(task: Task): string[] {
    return this.areaNamesFor(this.effectiveAreaIds(task));
  }

  /** Names of the Areas these ids point at, skipping any unknown. */
  areaNamesFor(areaIds: string[]): string[] {
    return areaIds.map((id) => this.areas.get(id)?.name).filter((name): name is string => Boolean(name));
  }

  /** Its project and Areas, as "MAF engagement · PIN"; empty when it isn't filed yet. */
  filedUnder(task: Task): string {
    return [this.projectName(task), ...this.areaNames(task)].filter(Boolean).join(" · ");
  }

  priorityName(task: Task): string | null {
    return (task.priorityLevelId && this.levels.get(task.priorityLevelId)?.name) || null;
  }

  /** Lower is more urgent; tasks with no known level sort after every level. */
  ladderPosition(task: Task): number {
    const level = task.priorityLevelId ? this.levels.get(task.priorityLevelId) : undefined;
    return level?.order ?? Number.MAX_SAFE_INTEGER;
  }
}

function byName<T extends { name: string }>(items: T[]): T[] {
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

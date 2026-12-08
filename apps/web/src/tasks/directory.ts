import type { Area, PriorityLevel, Project, ProjectMember, Task } from "life-dashboard-shared-types";
import { memberName } from "../projects/members";

/**
 * Looks up the names and ladder positions a task's ids point at, who is
 * on each shared Project, and lists the choices for filing a task.
 */
export class TaskDirectory {
  private readonly areas: Map<string, Area>;
  private readonly projects: Map<string, Project>;
  private readonly levels: Map<string, PriorityLevel>;

  constructor(
    areas: Area[],
    projects: Project[],
    levels: PriorityLevel[],
    /** Each shared Project's people, by project id. */
    private readonly members: ReadonlyMap<string, ProjectMember[]> = new Map(),
  ) {
    this.areas = new Map(areas.map((area) => [area.id, area]));
    this.projects = new Map(projects.map((project) => [project.id, project]));
    this.levels = new Map(levels.map((level) => [level.id, level]));
  }

  static empty(): TaskDirectory {
    return new TaskDirectory([], [], []);
  }

  /** A copy that also knows a just-created Area. */
  withArea(area: Area): TaskDirectory {
    return new TaskDirectory([...this.areas.values(), area], [...this.projects.values()], [...this.levels.values()], this.members);
  }

  /** A copy that also knows a just-created project, or a project's latest version. */
  withProject(project: Project): TaskDirectory {
    return new TaskDirectory([...this.areas.values()], [...this.projects.values(), project], [...this.levels.values()], this.members);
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

  /** Whether one task can wait on another: both personal, or both in the same shared Project. */
  canWaitOn(task: Pick<Task, "projectId">, other: Task): boolean {
    return this.sharedProjectOf(task)?.id === this.sharedProjectOf(other)?.id;
  }

  membersOf(projectId: string): ProjectMember[] {
    return this.members.get(projectId) ?? [];
  }

  /** Who a shared task is assigned to, by name; null when it's unassigned or they've left. */
  assigneeName(task: Task): string | null {
    if (!task.assignedToUserId || !task.projectId) return null;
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

  /** The task's own Area tags if it has any, otherwise its project's. */
  effectiveAreaIds(task: Task): string[] {
    if (task.areaIds.length > 0) return task.areaIds;
    return (task.projectId && this.projects.get(task.projectId)?.areaIds) || [];
  }

  areaNames(task: Task): string[] {
    return this.areaNamesFor(this.effectiveAreaIds(task));
  }

  /** Names of the Areas these ids point at, skipping any unknown. */
  areaNamesFor(areaIds: string[]): string[] {
    return areaIds.map((id) => this.areas.get(id)?.name).filter((name): name is string => Boolean(name));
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

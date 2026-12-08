import type { Area, PriorityLevel, Project, Task } from "life-dashboard-shared-types";

/** Looks up the names and ladder positions a task's ids point at, and lists the choices for filing one. */
export class TaskDirectory {
  private readonly areas: Map<string, Area>;
  private readonly projects: Map<string, Project>;
  private readonly levels: Map<string, PriorityLevel>;

  constructor(areas: Area[], projects: Project[], levels: PriorityLevel[]) {
    this.areas = new Map(areas.map((area) => [area.id, area]));
    this.projects = new Map(projects.map((project) => [project.id, project]));
    this.levels = new Map(levels.map((level) => [level.id, level]));
  }

  static empty(): TaskDirectory {
    return new TaskDirectory([], [], []);
  }

  /** A copy that also knows a just-created Area. */
  withArea(area: Area): TaskDirectory {
    return new TaskDirectory([...this.areas.values(), area], [...this.projects.values()], [...this.levels.values()]);
  }

  /** A copy that also knows a just-created project, or a project's latest version. */
  withProject(project: Project): TaskDirectory {
    return new TaskDirectory([...this.areas.values()], [...this.projects.values(), project], [...this.levels.values()]);
  }

  areasByName(): Area[] {
    return byName([...this.areas.values()]);
  }

  projectsByName(): Project[] {
    return byName([...this.projects.values()]);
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

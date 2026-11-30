import type { Area, PriorityLevel, Project, Task } from "life-dashboard-shared-types";

/** Looks up the names and ladder positions a task's ids point at. */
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

  projectName(task: Task): string | null {
    return (task.projectId && this.projects.get(task.projectId)?.name) || null;
  }

  /** The task's own Area tags if it has any, otherwise its project's. */
  areaNames(task: Task): string[] {
    const project = task.projectId ? this.projects.get(task.projectId) : undefined;
    const areaIds = task.areaIds.length > 0 ? task.areaIds : (project?.areaIds ?? []);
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

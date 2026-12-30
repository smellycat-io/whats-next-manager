import { withoutHiddenCosts } from "./tasks";
import { TableItem, projectPk, queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { resolveHighestUrgencyPriorityLevelId } from "./priority-resolution";
import { ProjectRole, canBeAssigned } from "./project-roles";
import { SharedProjectSettings, settingsOf, sharedProjectsOf } from "./shared-projects";
import { sprintWindowEnd } from "./tasks";

interface Reach {
  userId: string;
  role: ProjectRole;
  settings: SharedProjectSettings;
  /** The last day a deadline counts as due soon. */
  windowEnd: string;
}

/**
 * Whether a shared task reaches this person's own views (COLLABORATION.md,
 * Which shared tasks reach each person): they're its Lead or Involved; it's open,
 * unassigned and they made it (or their manager did for them), so it
 * doesn't drop out of sight; or it's open, unassigned and needs someone —
 * at or above the priority cutoff, or due within the sprint window — and
 * they're someone who can take it.
 */
export function reachesMember(task: TableItem, { userId, role, settings, windowEnd }: Reach): boolean {
  if (task.assignedToUserId === userId || ((task.involvedUserIds as string[] | undefined) ?? []).includes(userId)) return true;
  if (!task.assignedToUserId && !task.completed && task.createdBy === userId) return true;
  if (task.assignedToUserId || task.completed || !canBeAssigned(role) || !settings.showUnassignedToEveryone) return false;

  const importance = task.importance as number | undefined;
  const highPriority = importance !== undefined && importance <= settings.unassignedPriorityCutoff;
  const deadline = task.deadline as string | undefined;
  const dueSoon = settings.includeUnassignedDueSoon && deadline !== undefined && deadline <= windowEnd;
  return highPriority || dueSoon;
}

/**
 * The shared tasks that reach the user across every Project they're on.
 * Each carries the ladder level the user's own private Areas for its
 * Project give it, so their personal views can sort it; none when they
 * haven't filed the Project.
 */
export async function sharedTasksFor(userId: string, today: string): Promise<TableItem[]> {
  const windowEnd = sprintWindowEnd(today);
  const perProject = await Promise.all(
    (await sharedProjectsOf(userId)).map(async ({ projectId, metadata, role, membership }) => {
      const reach: Reach = { userId, role, settings: settingsOf(metadata), windowEnd };
      const tasks = (await queryByPk(projectPk(projectId), sortKeys.task.prefix)).filter((task) => reachesMember(task, reach));
      if (tasks.length === 0) return [];
      const priorityLevelId = await resolveHighestUrgencyPriorityLevelId(userId, (membership?.areaIds as string[] | undefined) ?? []);
      return tasks.map((task) => ({ ...withoutHiddenCosts(task, role), priorityLevelId }));
    }),
  );
  return perProject.flat();
}

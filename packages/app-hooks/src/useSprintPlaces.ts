import type { Project, Task, Workspace } from "life-dashboard-shared-types";
import {
  type DropTarget,
  type PlaceDays,
  type SprintLayout,
  currentSprint,
  inPlaceOrder,
  localToday,
  narrowLayout,
  placeTask,
  quarterOf,
  sprintAfter,
  sprintAnchorOf,
  sprintLayout,
} from "life-dashboard-task-rules";
import type { ApiClient } from "life-dashboard-api-client";
import { usePlaceOrders } from "./usePlaceOrders";
import { projectGoal, useProjectSprints } from "./useSprintGoals";

export interface SprintPlaces {
  /** The sections, with only the tasks shown: one person's, or a search's. */
  shown: SprintLayout<Task>;
  days: PlaceDays;
  goalOf: (startDate: string) => string | null;
  saveGoal: (startDate: string, goal: string) => Promise<boolean>;
  /** Puts a task next to the one it was dropped by, in the place's order for the whole team; everyone else keeps their order. */
  reorder: (place: string, taskId: string, target: DropTarget) => void;
  error: string | null;
}

/**
 * A Workspace Project's places (LIST.md): its tasks by sprint on the
 * person's own day, the team's order of each place, and its sprint goals.
 * Null on any other page. Both apps' List and Kanban use it.
 */
export function useSprintPlaces(api: ApiClient, project: Project | undefined, workspace: Workspace | undefined, tasks: Task[], shows: (task: Task) => boolean): SprintPlaces | null {
  const projectId = project?.shared && workspace ? project.id : null;
  const anchor = sprintAnchorOf(workspace);
  const today = localToday();
  const { sprint } = currentSprint(anchor, today);
  const through = quarterOf(anchor, sprintAfter(anchor, sprint).start).end;
  const projectSprints = useProjectSprints(api, projectId ? [projectId] : [], sprint.start, through);
  const placeOrders = usePlaceOrders(api, projectId);
  if (!projectId) return null;

  const own = [...(projectSprints.sprints.get(projectId)?.values() ?? [])];
  // Nothing marks a quarter planned yet: quarterly planning isn't built.
  const days: PlaceDays = { anchor, today, plannedSprints: new Set(own.filter((each) => each.planned).map((each) => each.startDate)), plannedQuarters: new Set() };
  return {
    shown: narrowLayout(sprintLayout(tasks, days, placeOrders.orders), shows),
    days,
    goalOf: (startDate) => projectGoal(projectSprints.sprints, projectId, startDate),
    saveGoal: (startDate, goal) => projectSprints.saveGoal(projectId, startDate, goal),
    reorder: (place, taskId, target) =>
      void placeOrders.save(
        place,
        placeTask(
          inPlaceOrder(tasks, place, placeOrders.orders[place]).map((task) => task.id),
          taskId,
          target,
        ),
      ),
    error: projectSprints.error ?? placeOrders.error,
  };
}

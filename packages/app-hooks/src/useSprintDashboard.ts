import type { Epic, Workspace } from "life-dashboard-shared-types";
import { type PlanningWeek, type Sprint, currentSprint, daysOfSprint, localToday, memberName, sprintAnchorOf } from "life-dashboard-task-rules";
import type { ApiClient } from "life-dashboard-api-client";
import { useEpics } from "./useEpics";
import { type ProjectSprints, useProjectSprints } from "./useSprintGoals";
import { useWorkspacePeople } from "./useWorkspacePeople";

export interface SprintDashboard {
  /** The Workspace's sprint: the one today is in, or in a planning week the next one. */
  sprint: Sprint;
  /** The planning week today is in, if it is. */
  planning: PlanningWeek | null;
  /** The sprint's 14 days, for the calendar. */
  days: string[];
  /** Each Project's goal and planning for the sprint. */
  sprints: ProjectSprints["sprints"];
  /** The Workspace's epics; null while loading. */
  epics: Epic[] | null;
  /** Someone on the Workspace, by name. */
  nameOf: (userId: string) => string;
  error: string | null;
}

/**
 * What the Workspace and Project dashboards load (BUDGETS.md, Sprint
 * dashboards): the Workspace's sprint, its Projects' goals and planning,
 * its epics, and who's who. Both apps use it.
 */
export function useSprintDashboard(api: ApiClient, workspace: Workspace, projectIds: readonly string[]): SprintDashboard {
  const { sprint, planning } = currentSprint(sprintAnchorOf(workspace), localToday());
  const projectSprints = useProjectSprints(api, projectIds, sprint.start, sprint.start);
  const { epics, error } = useEpics(api, workspace.id);
  const people = useWorkspacePeople(api, workspace.id);
  return {
    sprint,
    planning,
    days: daysOfSprint(sprint),
    sprints: projectSprints.sprints,
    epics,
    nameOf: (userId) => {
      const person = people.find((each) => each.userId === userId);
      return person ? memberName(person) : "Someone";
    },
    error: projectSprints.error ?? error,
  };
}

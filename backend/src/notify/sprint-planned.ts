import { rangeLabel, sprintPeriodOn } from "life-dashboard-task-rules";
import { getItem, projectPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { listProjectPeople } from "../lib/members";
import { placeDaysOf } from "../lib/task-places";
import { nameAmong, preview, pushToPerson } from "./push";

/**
 * Telling a Project's team its sprint is planned (SPRINT-PLANNING.md,
 * Finishing planning): everyone still on the Project but whoever finished
 * it, with the sprint's dates and goal. Runs in the background function.
 */
export async function notifySprintPlanned({ projectId, startDate, actorUserId }: { projectId: string; startDate: string; actorUserId: string }): Promise<void> {
  const [project, sprint, people, days] = await Promise.all([getItem(projectPk(projectId), METADATA_SK), getItem(projectPk(projectId), sortKeys.sprint.for(startDate)), listProjectPeople(projectId), placeDaysOf(projectId)]);
  if (!project || sprint?.planned !== true || !days) return;
  const period = sprintPeriodOn(days.anchor, startDate);
  const goal = sprint.goal ? ` · Goal: ${sprint.goal as string}` : "";
  const message = {
    title: `${nameAmong(people)(actorUserId)} finished planning ${project.name as string}'s sprint`,
    body: preview(`${rangeLabel(startDate, period.end)}${goal}`),
    url: `/#project/${encodeURIComponent(projectId)}`,
    tag: `sprint:${projectId}:${startDate}`,
  };
  await Promise.all(people.filter((person) => person.userId !== actorUserId).map((person) => pushToPerson(person.userId, message)));
}

import { deleteItem, getItem, queryByPk, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import { deleteSpaceContent, spaceFrom } from "./spaces";
import { assertNoAgentWorking, deleteAll, personalProjectTasks, unblockFrom, updatesOf } from "./project-tasks";

/**
 * Deletes a personal project with its tasks, their progress logs, its Drive and its chats;
 * other tasks that waited on one stop waiting. Refused while it has
 * contracts or logged time, so billing records never point at nothing
 * (CLIENTS-INVOICING.md), and while an agent is working on one of its
 * tasks.
 */
export async function deletePersonalProject(userId: string, projectId: string): Promise<void> {
  const pk = userPk(userId);
  const project = await getItem(pk, sortKeys.project.for(projectId));
  if (!project) throw notFound("Project");

  await assertUnbilled(userId, projectId, "deleted");

  const { tasks, allTasks } = await personalProjectTasks(pk, projectId);
  assertNoAgentWorking(tasks, "delete the project");
  await unblockFrom(pk, allTasks, new Set(tasks.map((task) => sortKeys.task.idOf(task))));
  await deleteAll([...(await updatesOf(tasks)), ...tasks]);
  await deleteSpaceContent(spaceFrom({ kind: "project", id: projectId, ownerId: userId }));
  await deleteItem(pk, project.sk);
}

/** Refuses when the project has contracts or logged time, so billing records never point at nothing (CLIENTS-INVOICING.md). */
export async function assertUnbilled(userId: string, projectId: string, what: "deleted" | "made an Area"): Promise<void> {
  const pk = userPk(userId);
  const [contracts, timeEntries] = await Promise.all([queryByPk(pk, sortKeys.contract.prefix), queryByPk(pk, sortKeys.timeEntry.prefix)]);
  const billed =
    contracts.some((contract) => ((contract.projectIds as string[] | undefined) ?? []).includes(projectId)) ||
    timeEntries.some((entry) => entry.projectId === projectId);
  if (billed) throw conflict(`This project has contracts or logged time, so it can't be ${what}`);
}

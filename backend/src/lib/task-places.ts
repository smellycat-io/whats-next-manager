import { type PlaceChange, type PlaceDays, type PlacedTask, parsePlace, placeAfter, placeForNew, placeShows, readTask, sprintAnchorOf } from "life-dashboard-task-rules";
import { badRequest } from "../http/errors";
import { type TableItem, getItem, projectPk, queryByPk, workspacePk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { callerDay } from "../http/local-day";

/**
 * Where a Workspace Project's tasks are (LIST.md, Where a task is). The
 * rules are task-rules' places.ts; this reads what they depend on and
 * applies them as tasks are read and saved, so every caller, app,
 * manager or connector, sees the same place and status.
 */

/** What a Project's places depend on, on the caller's day; null for a Project outside a Workspace. */
export async function placeDaysOf(projectId: string, today = callerDay()): Promise<PlaceDays | null> {
  const project = await getItem(projectPk(projectId), METADATA_SK);
  const workspaceId = project?.workspaceId as string | undefined;
  if (!workspaceId) return null;
  const [workspace, sprints] = await Promise.all([getItem(workspacePk(workspaceId), METADATA_SK), queryByPk(projectPk(projectId), sortKeys.sprint.prefix)]);
  return {
    anchor: sprintAnchorOf(workspace as { sprintAnchor?: string | null } | undefined),
    today,
    plannedSprints: new Set(sprints.filter((sprint) => sprint.planned === true).map((sprint) => sortKeys.sprint.idOf(sprint))),
    // Which quarters the Project has planned; nothing marks one yet (quarterly planning isn't built).
    plannedQuarters: new Set((project?.plannedQuarters as string[] | undefined) ?? []),
  };
}

const PROJECT_PREFIX = projectPk("");
const placedOf = (item: TableItem) => ({ ...item, status: item.status ?? "Backlog", deadline: item.deadline ?? null, completed: item.completed === true }) as TableItem & PlacedTask;

/** Tasks as they read today: each Workspace Project's with its place, status and where it rolled over from. Others as they are. */
export async function withPlaces(items: TableItem[], today = callerDay()): Promise<TableItem[]> {
  const projectIds = [...new Set(items.map((item) => item.pk).filter((pk) => pk.startsWith(PROJECT_PREFIX)))].map((pk) => pk.slice(PROJECT_PREFIX.length));
  const days = new Map(await Promise.all(projectIds.map(async (id) => [projectPk(id), await placeDaysOf(id, today)] as const)));
  return items.map((item) => {
    const placeDays = days.get(item.pk);
    return placeDays ? readTask(placedOf(item), placeDays) : item;
  });
}

/** The place and status a new Workspace Project task starts with; nothing for other tasks. */
export async function placeOfNewTask(projectId: string | undefined, fields: Record<string, unknown>): Promise<Record<string, unknown>> {
  const days = projectId && (await placeDaysOf(projectId));
  return days ? placeForNew(placedOf(fields as TableItem), days) : {};
}

/** The place and status a save moves a Workspace Project task to, if it moves it (LIST.md, Moving a task and Deadlines). */
export async function placeOfSavedTask(projectId: string | undefined, current: TableItem | undefined, change: PlaceChange): Promise<Record<string, unknown>> {
  const days = projectId && current && (await placeDaysOf(projectId));
  if (change.place !== undefined) {
    const place = parsePlace(change.place);
    if (!days) throw badRequest("Only a Workspace Project's tasks have a place");
    if (!place || !placeShows(place, days)) throw badRequest("place must be a sprint, backlog or quarter the List shows today");
    if (current?.completed === true) throw badRequest("A done task has no place to move to; reopen it first");
  }
  if (!days) return {};
  return placeAfter(placedOf(current), change, days) ?? {};
}

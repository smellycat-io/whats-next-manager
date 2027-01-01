import { TableItem, getItem, queryByPk, userPk } from "../db/client";
import { filingOf, mayFileUnderArea } from "life-dashboard-task-rules";
import { sortKeys } from "../db/keys";
import { badRequest } from "../http/errors";
import { idListOf } from "../http/request-body";
import { queryTasks } from "./task-items";

/**
 * Area kinds decide billing (see CLIENTS-INVOICING.md): Work Areas are
 * billable through contracts; Life and Project Areas are tracked as the
 * user's own cost.
 */
export const AREA_KINDS = ["life", "work", "project"] as const;
export type AreaKind = (typeof AREA_KINDS)[number];
export const DEFAULT_AREA_KIND: AreaKind = "life";

function isAreaKind(value: unknown): value is AreaKind {
  return AREA_KINDS.includes(value as AreaKind);
}

export function kindOf(area: TableItem): AreaKind {
  return isAreaKind(area.kind) ? area.kind : DEFAULT_AREA_KIND;
}

/** An archived Area is hidden, with its tasks, until it's restored (DATA-MODEL.md). */
export const isArchived = (area: TableItem): boolean => typeof area.archivedAt === "string";

/** The user's Areas that aren't archived. */
export async function activeAreas(userId: string): Promise<TableItem[]> {
  return (await queryByPk(userPk(userId), sortKeys.area.prefix)).filter((area) => !isArchived(area));
}

/** A check for tasks filed only under archived Areas (and in no project), which are hidden with them. */
export async function hiddenByArchive(userId: string): Promise<(task: TableItem) => boolean> {
  const archived = new Set((await queryByPk(userPk(userId), sortKeys.area.prefix)).filter(isArchived).map((area) => sortKeys.area.idOf(area)));
  return (task) => {
    const areaIds = (task.areaIds as string[] | undefined) ?? [];
    return archived.size > 0 && !task.projectId && areaIds.length > 0 && areaIds.every((id) => archived.has(id));
  };
}

/** The user's Areas with these ids. Ids with no Area are skipped. */
export async function getAreas(userId: string, areaIds: string[]): Promise<TableItem[]> {
  const pk = userPk(userId);
  const areas = await Promise.all(
    [...new Set(areaIds)].map((id) => getItem(pk, sortKeys.area.for(id))),
  );
  return areas.filter((area): area is TableItem => area !== undefined);
}

/**
 * Rejects filing a project under more than one Area, or under an Area the
 * person doesn't have (AREAS.md, Filing). An Area holds any number of them.
 */
export async function assertFilingAreas(userId: string, areaIds: unknown): Promise<string[]> {
  const ids = idListOf(areaIds, "areaIds must be a list of Area ids");
  if (ids.length > 1) throw badRequest("A project is filed under one Area at most");
  const active = new Set((await activeAreas(userId)).map((area) => sortKeys.area.idOf(area)));
  if (ids.some((id) => !active.has(id))) throw badRequest("That Area isn't one of yours");
  return ids;
}

export const WORKSPACE_FILING_MESSAGE = "A Project in a Workspace can't be filed under an Area: it's listed under its Workspace";

/** Refuses filing a Workspace's Project under an Area; clearing its filing is fine. */
export function assertFilingAllowed(metadata: TableItem, areaIds: string[]): void {
  if (areaIds.length && !mayFileUnderArea({ workspaceId: metadata.workspaceId as string | undefined })) throw badRequest(WORKSPACE_FILING_MESSAGE);
}

/**
 * The one Area a project is filed under, as a list (`filingOf`): a
 * personal project's own, or the caller's on a shared Project's lookup,
 * none while that Project is in a Workspace. An older project tagged with
 * several keeps the first.
 */
export function filedUnder(item: TableItem | undefined, metadata?: TableItem): string[] {
  return filingOf({ areaIds: item?.areaIds as string[] | undefined, workspaceId: metadata?.workspaceId as string | undefined });
}

const ONE_WORK_AREA_MESSAGE =
  "A project or task can belong to at most one Work Area, so its work is never billed twice";

/** Rejects a set of Area tags that includes more than one Work Area. */
export async function assertAtMostOneWorkArea(userId: string, areaIds: string[]): Promise<void> {
  const areas = await getAreas(userId, areaIds);
  if (areas.filter((area) => kindOf(area) === "work").length > 1) {
    throw badRequest(ONE_WORK_AREA_MESSAGE);
  }
}

/**
 * Rejects turning an Area into a Work Area when some project or task is
 * already tagged with it and with another Work Area.
 */
export async function assertCanBecomeWorkArea(userId: string, areaId: string): Promise<void> {
  const pk = userPk(userId);
  const [areas, projects, tasks] = await Promise.all([
    activeAreas(userId),
    queryByPk(pk, sortKeys.project.prefix),
    queryTasks(pk),
  ]);

  const workAreaIds = new Set(
    areas.filter((area) => kindOf(area) === "work").map((area) => sortKeys.area.idOf(area)),
  );
  workAreaIds.add(areaId);

  const wouldHaveTwoWorkAreas = [...projects, ...tasks].some((item) => {
    const itemAreaIds = (item.areaIds as string[] | undefined) ?? [];
    return (
      itemAreaIds.includes(areaId) &&
      itemAreaIds.filter((id) => workAreaIds.has(id)).length > 1
    );
  });
  if (wouldHaveTwoWorkAreas) throw badRequest(ONE_WORK_AREA_MESSAGE);
}

/**
 * The kind that decides how a project's work counts: work if any of its
 * Areas is a Work Area, else project, else life, else unassigned. A
 * project can carry several Areas, but is billed as at most one kind.
 */
export function billingKindOf(project: TableItem, areasById: Map<string, TableItem>) {
  const kinds = ((project.areaIds as string[] | undefined) ?? [])
    .map((id) => areasById.get(id))
    .filter((area): area is TableItem => area !== undefined)
    .map(kindOf);
  return (["work", "project", "life"] as const).find((kind) => kinds.includes(kind)) ?? "unassigned";
}

/** An Area as the API returns it. */
export function toArea(item: TableItem) {
  return {
    id: sortKeys.area.idOf(item),
    name: item.name,
    kind: kindOf(item),
    defaultPriorityLevelId: item.defaultPriorityLevelId,
    // Only ever present on shared Areas (sparse GSI1 — household sharing, see ROADMAP.md);
    // normalized to null here so API consumers always see the field rather
    // than having to check for its absence.
    sharedWorkspaceId: item.sharedWorkspaceId ?? null,
    archived: isArchived(item),
  };
}

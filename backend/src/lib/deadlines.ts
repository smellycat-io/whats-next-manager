import { randomUUID } from "crypto";
import type { CalendarDeadline, Deadline, DeadlineInput, DeadlineLink } from "life-dashboard-shared-types";
import { type TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertIsoDate, pickDefinedFields } from "../http/request-body";
import { spaceTasks, workspaceProjects } from "./space-tasks";
import { activeAreas } from "./areas";
import { can } from "./project-roles";
import { sharedProjectsOf } from "./shared-projects";
import { type Space, type SpaceRef, refOf, spaceFrom } from "./spaces";
import { listWorkspaces } from "./workspaces";
import { type MatchJob, sendMatch } from "./deadline-match-queue";
import { managerSettings } from "../manager/settings";

/**
 * A space's deadlines and their links to tasks (DEADLINES.md). A link is
 * kept after someone unlinks it by hand, marked `unlinked`, so the
 * manager's matching never suggests that task again.
 */

const NAME_MAX = 200;
const DESCRIPTION_MAX = 2000;
const ID_MAX = 100;

export function linkKey(deadlineId: string, taskId: string): string {
  return `${deadlineId}#${taskId}`;
}

function assertText(value: unknown, field: string, max: number, required: boolean): void {
  if (value === undefined && !required) return;
  if (typeof value !== "string" || (required && !value.trim())) throw badRequest(`${field} is required`);
  if (value.length > max) throw badRequest(`${field} can be up to ${max} characters`);
}

function checked(input: DeadlineInput, creating: boolean): DeadlineInput {
  assertText(input.name, "name", NAME_MAX, creating);
  assertIsoDate(input.date, "date");
  if (creating && !input.date) throw badRequest("date is required");
  if (input.description !== undefined && input.description !== null) assertText(input.description, "description", DESCRIPTION_MAX, false);
  if (creating && input.trackerRowId !== undefined) assertText(input.trackerRowId, "trackerRowId", ID_MAX, true);
  const fields = pickDefinedFields(input, creating ? ["name", "date", "description", "trackerRowId"] : ["name", "date", "description"]);
  if (typeof fields.name === "string") fields.name = fields.name.trim();
  // An empty description is none.
  if (fields.description === "") fields.description = null;
  return fields;
}

function onCalendar(space: Space, item: TableItem): CalendarDeadline {
  return { id: space.deadlines.idOf(item), name: item.name as string, date: item.date as string, space: { kind: space.kind as Deadline["space"]["kind"], id: space.id } };
}

/** How long a run in AWS shows as checking before it's taken to have failed. */
const MATCH_TIMEOUT_MS = 2 * 60_000;

function matchingOf(item: TableItem): Deadline["matching"] {
  if (item.matchState === "queued") return "queued";
  if (item.matchState === "working" && Date.now() - Date.parse(item.matchRequestedAt as string) < MATCH_TIMEOUT_MS) return "working";
  return null;
}

/** A deadline, with its live links; its suggestions leave out any task linked since, or not among `seen`. */
function toDeadline(space: Space, item: TableItem, links: TableItem[], seen?: Set<string>): Deadline {
  const linked = new Set(links.map((link) => link.taskId as string));
  return {
    ...onCalendar(space, item),
    description: (item.description as string | null | undefined) ?? null,
    links: links.map(
      (link): DeadlineLink => ({ taskId: link.taskId as string, source: link.source as DeadlineLink["source"], linkedBy: link.linkedBy as string, linkedAt: link.linkedAt as string }),
    ),
    suggestions: ((item.suggestions as string[] | undefined) ?? []).filter((taskId) => !linked.has(taskId) && (!seen || seen.has(taskId))),
    matching: matchingOf(item),
    matchedAt: (item.matchedAt as string | undefined) ?? null,
    trackerRowId: (item.trackerRowId as string | undefined) ?? null,
  };
}

export async function deadlineItem(space: Space, deadlineId: string): Promise<TableItem> {
  const item = await getItem(space.pk, space.deadlines.for(deadlineId));
  if (!item) throw notFound("Deadline");
  return item;
}

/** The space's tasks the person sees: in a Workspace, those of the Projects they reach. */
export async function tasksSeenBy(space: Space, userId: string) {
  return spaceTasks(space, space.kind === "workspace" ? await workspaceProjects(space.id, [userId]) : []);
}

export async function linksOf(space: Space, deadlineId: string): Promise<TableItem[]> {
  return queryByPk(space.pk, space.deadlineLinks.for(`${deadlineId}#`));
}

/** The space's deadlines, soonest first, each with its linked tasks that are still in the space and the person sees. */
export async function listDeadlines(space: Space, userId: string): Promise<Deadline[]> {
  const [items, links, tasks] = await Promise.all([queryByPk(space.pk, space.deadlines.prefix), queryByPk(space.pk, space.deadlineLinks.prefix), tasksSeenBy(space, userId)]);
  const taskIds = new Set(tasks.map(({ task }) => sortKeys.task.idOf(task)));
  const live = links.filter((link) => !link.unlinked && taskIds.has(link.taskId as string)).sort((a, b) => (a.linkedAt as string).localeCompare(b.linkedAt as string));
  return items
    .map((item) => toDeadline(space, item, live.filter((link) => link.deadlineId === space.deadlines.idOf(item)), taskIds))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export async function addDeadline(space: Space, userId: string, input: DeadlineInput): Promise<Deadline> {
  const fields = checked(input, true);
  const now = new Date().toISOString();
  const item: TableItem = { pk: space.pk, sk: space.deadlines.for(randomUUID()), type: "DEADLINE", description: null, ...fields, createdBy: userId, createdAt: now, updatedAt: now };
  await putItem(item);
  const matched = await requestMatch(space, space.deadlines.idOf(item), userId);
  return toDeadline(space, matched, []);
}

/** Changes it; a new date or description has the manager check its matches again. */
export async function updateDeadline(space: Space, userId: string, deadlineId: string, input: DeadlineInput): Promise<Deadline> {
  const before = await deadlineItem(space, deadlineId);
  const fields = checked(input, false);
  let item = (await updateItem(space.pk, space.deadlines.for(deadlineId), { ...fields, updatedAt: new Date().toISOString() }))!;
  if (item.date !== before.date || item.description !== before.description) item = await requestMatch(space, deadlineId, userId);
  return toDeadline(space, item, (await linksOf(space, deadlineId)).filter((link) => !link.unlinked));
}

/**
 * Has the manager check which of the space's tasks the deadline's
 * description covers (DEADLINES.md, Matching): in AWS, or queued for the
 * Mac of a space whose manager runs on Ollama.
 */
async function requestMatch(space: Space, deadlineId: string, userId: string): Promise<TableItem> {
  const settings = await managerSettings(space);
  const job: MatchJob = { space: refOf(space), deadlineId, userId };
  const item = (await updateItem(space.pk, space.deadlines.for(deadlineId), {
    matchState: settings.engine === "ollama" ? "queued" : "working",
    matchRequestedBy: userId,
    matchRequestedAt: new Date().toISOString(),
  }))!;
  await sendMatch(job, settings);
  return item;
}

/** Re-check matches: has the manager look for the deadline's tasks again. */
export async function recheckDeadline(space: Space, userId: string, deadlineId: string): Promise<Deadline> {
  await deadlineItem(space, deadlineId);
  const item = await requestMatch(space, deadlineId, userId);
  return toDeadline(space, item, (await linksOf(space, deadlineId)).filter((link) => !link.unlinked));
}

/** Deletes a deadline and its links; its tasks stay as they are. */
export async function deleteDeadline(space: Space, deadlineId: string): Promise<void> {
  const item = await deadlineItem(space, deadlineId);
  await Promise.all((await linksOf(space, deadlineId)).map((link) => deleteItem(link.pk, link.sk)));
  await deleteItem(item.pk, item.sk);
}

/**
 * Links a task in the space to the deadline, or links it again after an
 * unlink (Undo). Confirming one of the manager's suggestions records it as
 * found by the manager (`auto`).
 */
export async function linkTask(space: Space, userId: string, deadlineId: string, taskId: string): Promise<DeadlineLink> {
  const deadline = await deadlineItem(space, deadlineId);
  const source: DeadlineLink["source"] = ((deadline.suggestions as string[] | undefined) ?? []).includes(taskId) ? "auto" : "manual";
  if (!(await tasksSeenBy(space, userId)).some(({ task }) => sortKeys.task.idOf(task) === taskId)) throw notFound("Task");
  const link: TableItem = { pk: space.pk, sk: space.deadlineLinks.for(linkKey(deadlineId, taskId)), type: "DEADLINE_LINK", deadlineId, taskId, source, linkedBy: userId, linkedAt: new Date().toISOString() };
  await putItem(link);
  return { taskId, source, linkedBy: userId, linkedAt: link.linkedAt as string };
}

/** Unlinks a task, remembering who did, so the manager never links it again. */
export async function unlinkTask(space: Space, userId: string, deadlineId: string, taskId: string): Promise<void> {
  const sk = space.deadlineLinks.for(linkKey(deadlineId, taskId));
  const link = await getItem(space.pk, sk);
  if (!link || link.unlinked) throw notFound("Link");
  await updateItem(space.pk, sk, { unlinked: true, unlinkedBy: userId, unlinkedAt: new Date().toISOString() });
}

/**
 * Every deadline the person can see, for Home's calendar (DEADLINES.md):
 * their Areas' and own projects', and those of the Workspaces and shared
 * Projects whose tasks their role sees, each named with its space.
 */
export async function homeDeadlines(userId: string): Promise<CalendarDeadline[]> {
  const [areas, personal, workspaces, shared] = await Promise.all([activeAreas(userId), queryByPk(userPk(userId), sortKeys.project.prefix), listWorkspaces(userId), sharedProjectsOf(userId)]);
  const spaces: { ref: SpaceRef; name: string }[] = [
    ...areas.map((area) => ({ ref: { kind: "area" as const, id: sortKeys.area.idOf(area), ownerId: userId }, name: area.name as string })),
    ...personal.map((project) => ({ ref: { kind: "project" as const, id: sortKeys.project.idOf(project), ownerId: userId }, name: project.name as string })),
    ...workspaces.filter(({ role }) => can(role, "tasks", "view")).map(({ id, name }) => ({ ref: { kind: "workspace" as const, id, ownerId: null }, name: name as string })),
    ...shared.filter(({ role }) => can(role, "tasks", "view")).map(({ projectId, metadata }) => ({ ref: { kind: "project" as const, id: projectId, ownerId: null }, name: metadata.name as string })),
  ];
  const each = await Promise.all(
    spaces.map(async ({ ref, name }) => {
      const space = spaceFrom(ref);
      return (await queryByPk(space.pk, space.deadlines.prefix)).map((item) => ({ ...onCalendar(space, item), spaceName: name }));
    }),
  );
  return each.flat().sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

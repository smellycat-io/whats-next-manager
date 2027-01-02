import { Request, Router } from "express";
import { SPRINT_GOAL_MAX, isSprintStart, plannableSprints, sprintGoalText } from "life-dashboard-task-rules";
import type { ProjectSprint, SprintGoal } from "life-dashboard-shared-types";
import { requireRole } from "../auth/project-access";
import { type TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertIsoDate, bodyOf } from "../http/request-body";
import { placeDaysOf } from "../lib/task-places";
import { type Scope, projectScope } from "../lib/scopes";
import { invokeReplyFunction } from "../manager/reply-function";

/** A goal from a request body, on one line; null for a blank one. */
function goalFrom(req: Request): string | null {
  const { goal: raw } = bodyOf<{ goal?: unknown }>(req.body);
  if (raw !== undefined && raw !== null && typeof raw !== "string") throw badRequest("goal must be text");
  const goal = sprintGoalText(raw);
  if (goal && goal.length > SPRINT_GOAL_MAX) throw badRequest(`goal must be at most ${SPRINT_GOAL_MAX} characters`);
  return goal;
}

/** The SPRINT# items in a partition starting from `?from=` to `?to=`, both ends included, by start. */
async function sprintsInRange(req: Request, pk: string): Promise<TableItem[]> {
  const { from, to } = req.query as { from?: string; to?: string };
  assertIsoDate(from, "from");
  assertIsoDate(to, "to");
  return (await queryByPk(pk, sortKeys.sprint.prefix))
    .filter((item) => {
      const start = sortKeys.sprint.idOf(item);
      return (!from || start >= from) && (!to || start <= to);
    })
    .sort((a, b) => a.sk.localeCompare(b.sk));
}

const notASprintStart = () => badRequest("startDate must be the first day of one of the Workspace's sprints");

/**
 * A Workspace's sprint goals (SPRINTS.md): one item per sprint that had a
 * goal, `SPRINT#<start date>` in the Workspace's partition, kept readable
 * for everyone on it (being on it is the settings' view). Goals are set on each Project now (below).
 */
export function sprintsRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  // ?from=YYYY-MM-DD&to=YYYY-MM-DD → the goals of sprints starting in that range, both ends included.
  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "settings:view");
    const goals: SprintGoal[] = (await sprintsInRange(req, scope.pk)).map((item) => ({ startDate: sortKeys.sprint.idOf(item), goal: item.goal as string }));
    res.json(goals);
  });

  return router;
}

function toProjectSprint(startDate: string, item: TableItem | undefined): ProjectSprint {
  return {
    startDate,
    goal: (item?.goal as string | undefined) ?? null,
    planned: item?.planned === true,
    plannedBy: (item?.plannedBy as string | undefined) ?? null,
    plannedAt: (item?.plannedAt as string | undefined) ?? null,
    plannedOn: (item?.plannedOn as string | undefined) ?? null,
    teamApproved: item?.teamApproved === true,
  };
}

/**
 * A Workspace Project's own sprints (LIST.md, Who plans what): its goal
 * for each, and whether its team has planned it, `SPRINT#<start date>` in
 * the Project's partition, on the Workspace's calendar. Everyone on the
 * Project sees them; whoever can edit its tasks sets the goal and finishes
 * planning (SPRINT-PLANNING.md).
 */
export const projectSprintsRouter = Router({ mergeParams: true });

const projectOf = (req: Request) => projectScope((req.params as { projectId: string }).projectId);

/** The Project's place days, or a 404 for a Project outside a Workspace, which has no sprints. */
async function workspaceCalendarOf(projectId: string) {
  const days = await placeDaysOf(projectId);
  if (!days) throw notFound("Workspace Project");
  return days;
}

// ?from=&to= → the Project's sprints that have a goal or planning, starting in that range.
projectSprintsRouter.get("/", async (req, res) => {
  const scope = projectOf(req);
  await requireRole(req, scope, "tasks:view");
  await workspaceCalendarOf(scope.id);
  res.json((await sprintsInRange(req, scope.pk)).map((item) => toProjectSprint(sortKeys.sprint.idOf(item), item)));
});

// { goal }: sets the Project's goal for one sprint; a blank one clears it.
projectSprintsRouter.put("/:startDate", async (req, res) => {
  const scope = projectOf(req);
  await requireRole(req, scope, "tasks:edit");
  const { startDate } = req.params;
  assertIsoDate(startDate, "startDate");
  if (!isSprintStart((await workspaceCalendarOf(scope.id)).anchor, startDate)) throw notASprintStart();
  const goal = goalFrom(req);
  const key = { pk: projectPk(scope.id), sk: sortKeys.sprint.for(startDate) };
  const current = await getItem(key.pk, key.sk);
  // A sprint with nothing left to say about it keeps no item.
  if (!goal && current?.planned !== true) {
    if (current) await deleteItem(key.pk, key.sk);
    res.json(toProjectSprint(startDate, undefined));
    return;
  }
  const updates = { goal, updatedBy: req.userId, updatedAt: new Date().toISOString() };
  const saved = current ? await updateItem(key.pk, key.sk, updates) : { ...key, type: "SPRINT", ...updates };
  if (!current) await putItem(saved as TableItem);
  res.json(toProjectSprint(startDate, saved));
});

// { planned: true, teamApproved: true, plannedOn } finishes planning the sprint (SPRINT-PLANNING.md, Finishing planning) and tells
// the team; { planned: false } is its Undo, which tells no one. Only a sprint that can be planned today.
projectSprintsRouter.put("/:startDate/planning", async (req, res) => {
  const scope = projectOf(req);
  await requireRole(req, scope, "tasks:edit");
  const { startDate } = req.params;
  const { planned, teamApproved, plannedOn } = bodyOf<{ planned?: unknown; teamApproved?: unknown; plannedOn?: unknown }>(req.body);
  if (typeof planned !== "boolean") throw badRequest("planned must be true or false");
  const key = { pk: projectPk(scope.id), sk: sortKeys.sprint.for(startDate) };
  const current = await getItem(key.pk, key.sk);
  if (planned) {
    if (teamApproved !== true) throw badRequest("Check Team approved to finish planning");
    assertPlannedOn(plannedOn);
    const days = await workspaceCalendarOf(scope.id);
    if (current?.planned !== true && !plannableSprints(days).includes(startDate)) throw badRequest("Only this sprint, or the next one in this sprint's last week, can be planned");
  } else if (current?.planned !== true) {
    throw badRequest("That sprint isn't planned");
  }
  const now = new Date().toISOString();
  const updates = planned
    ? { planned: true, plannedBy: req.userId, plannedAt: now, plannedOn, teamApproved: true, updatedBy: req.userId, updatedAt: now }
    : { planned: null, plannedBy: null, plannedAt: null, plannedOn: null, teamApproved: null, updatedBy: req.userId, updatedAt: now };
  let saved: TableItem | undefined;
  if (!planned && !current?.goal) {
    await deleteItem(key.pk, key.sk);
  } else if (current) {
    saved = await updateItem(key.pk, key.sk, updates);
  } else {
    saved = { ...key, type: "SPRINT", goal: null, ...updates };
    await putItem(saved);
  }
  if (planned && current?.planned !== true && process.env.MANAGER_REPLY_FUNCTION_NAME) {
    await invokeReplyFunction({ kind: "sprint_planned_notify", projectId: scope.id, startDate, actorUserId: req.userId }).catch((error) => console.error("Couldn't ask to notify a planned sprint", error));
  }
  res.json(toProjectSprint(startDate, saved));
});

const DAY_MS = 86_400_000;

/** The planner's own day: a date no more than a day from today in UTC, as any time zone's is. */
function assertPlannedOn(plannedOn: unknown): asserts plannedOn is string {
  if (typeof plannedOn !== "string") throw badRequest("plannedOn must be the planner's day, YYYY-MM-DD");
  assertIsoDate(plannedOn, "plannedOn");
  if (Math.abs(Date.parse(`${plannedOn}T12:00:00Z`) - Date.now()) > 1.5 * DAY_MS) throw badRequest("plannedOn must be today, on the planner's calendar");
}

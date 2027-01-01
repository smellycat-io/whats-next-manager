import { Request, Router } from "express";
import { SPRINT_GOAL_MAX, isSprintStart, sprintAnchorOf, sprintGoalText } from "life-dashboard-task-rules";
import type { ProjectSprint, SprintGoal } from "life-dashboard-shared-types";
import { requireRole } from "../auth/project-access";
import { type TableItem, deleteItem, getItem, projectPk, putItem, queryByPk, updateItem } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertIsoDate, bodyOf } from "../http/request-body";
import { placeDaysOf } from "../lib/task-places";
import { type Scope, projectScope } from "../lib/scopes";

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
 * A Workspace's sprint goals (SPRINTS.md): one item per sprint that has a
 * goal, `SPRINT#<start date>` in the Workspace's partition. Everyone on
 * the Workspace sees them; Owners and Managers set them.
 */
export function sprintsRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  // ?from=YYYY-MM-DD&to=YYYY-MM-DD → the goals of sprints starting in that range, both ends included.
  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "sprints:view");
    const goals: SprintGoal[] = (await sprintsInRange(req, scope.pk)).map((item) => ({ startDate: sortKeys.sprint.idOf(item), goal: item.goal as string }));
    res.json(goals);
  });

  // { goal }: sets one sprint's goal; a blank one clears it, so the sprint says "Not picked yet" again.
  router.put("/:startDate", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "sprints:edit");
    const { startDate } = req.params;
    assertIsoDate(startDate, "startDate");
    const metadata = await getItem(scope.pk, METADATA_SK);
    if (!metadata) throw notFound("Workspace");
    if (!isSprintStart(sprintAnchorOf(metadata as { sprintAnchor?: string | null }), startDate)) throw notASprintStart();
    const goal = goalFrom(req);
    if (!goal) {
      await deleteItem(scope.pk, sortKeys.sprint.for(startDate));
      res.status(204).send();
      return;
    }
    await putItem({ pk: scope.pk, sk: sortKeys.sprint.for(startDate), type: "SPRINT", goal, updatedBy: req.userId, updatedAt: new Date().toISOString() });
    res.json({ startDate, goal } satisfies SprintGoal);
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
    teamApproved: item?.teamApproved === true,
  };
}

/**
 * A Workspace Project's own sprints (LIST.md, Who plans what): its goal
 * for each, and whether its team has planned it, `SPRINT#<start date>` in
 * the Project's partition, on the Workspace's calendar. Everyone on the
 * Project sees them; whoever can edit its tasks sets the goal. Sprint
 * planning, not built yet, is what marks a sprint planned.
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

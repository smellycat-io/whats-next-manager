import { Request, Router } from "express";
import { SPRINT_GOAL_MAX, isSprintStart, sprintAnchorOf, sprintGoalText } from "life-dashboard-task-rules";
import type { SprintGoal } from "life-dashboard-shared-types";
import { requireRole } from "../auth/project-access";
import { deleteItem, getItem, putItem, queryByPk } from "../db/client";
import { METADATA_SK, sortKeys } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { assertIsoDate, bodyOf } from "../http/request-body";
import type { Scope } from "../lib/scopes";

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
    const { from, to } = req.query as { from?: string; to?: string };
    assertIsoDate(from, "from");
    assertIsoDate(to, "to");
    const goals: SprintGoal[] = (await queryByPk(scope.pk, sortKeys.sprint.prefix))
      .map((item) => ({ startDate: sortKeys.sprint.idOf(item), goal: item.goal as string }))
      .filter((sprint) => (!from || sprint.startDate >= from) && (!to || sprint.startDate <= to))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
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
    if (!isSprintStart(sprintAnchorOf(metadata as { sprintAnchor?: string | null }), startDate)) throw badRequest("startDate must be the first day of one of the Workspace's sprints");
    const { goal: raw } = bodyOf<{ goal?: unknown }>(req.body);
    if (raw !== undefined && raw !== null && typeof raw !== "string") throw badRequest("goal must be text");
    const goal = sprintGoalText(raw);
    if (goal && goal.length > SPRINT_GOAL_MAX) throw badRequest(`goal must be at most ${SPRINT_GOAL_MAX} characters`);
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

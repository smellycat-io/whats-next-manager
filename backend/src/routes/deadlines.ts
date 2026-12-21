import { Router } from "express";
import type { DeadlineInput } from "life-dashboard-shared-types";
import { bodyOf } from "../http/request-body";
import { addDeadline, deleteDeadline, linkTask, listDeadlines, recheckDeadline, unlinkTask, updateDeadline } from "../lib/deadlines";
import type { SpaceOf } from "../lib/spaces";

/**
 * A space's deadlines (DEADLINES.md). Whoever sees its tasks sees them;
 * whoever can edit its tasks adds, changes and links them.
 */
export function deadlinesRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  const ids = (params: Record<string, string>) => [params.deadlineId as string, params.taskId as string] as const;

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:view");
    res.json(await listDeadlines(space, req.userId));
  });

  router.post("/", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:edit");
    res.status(201).json(await addDeadline(space, req.userId, bodyOf<DeadlineInput>(req.body)));
  });

  router.put("/:deadlineId", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:edit");
    res.json(await updateDeadline(space, req.userId, req.params.deadlineId as string, bodyOf<DeadlineInput>(req.body)));
  });

  // Re-check matches: the manager looks for the deadline's tasks again.
  router.post("/:deadlineId/match", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:edit");
    res.json(await recheckDeadline(space, req.userId, req.params.deadlineId as string));
  });

  router.delete("/:deadlineId", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:edit");
    await deleteDeadline(space, req.params.deadlineId as string);
    res.status(204).send();
  });

  // Linking by hand; also Undo after an unlink.
  router.put("/:deadlineId/links/:taskId", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:edit");
    const [deadlineId, taskId] = ids(req.params);
    res.json(await linkTask(space, req.userId, deadlineId, taskId));
  });

  router.delete("/:deadlineId/links/:taskId", async (req, res) => {
    const { space } = await spaceOf(req, "tasks:edit");
    const [deadlineId, taskId] = ids(req.params);
    await unlinkTask(space, req.userId, deadlineId, taskId);
    res.status(204).send();
  });

  return router;
}

import { Router } from "express";
import type { TrackerRowInput } from "life-dashboard-shared-types";
import { bodyOf } from "../http/request-body";
import type { SpaceOf } from "../lib/spaces";
import { addTrackerRow, deleteTrackerRow, replaceTracker, trackerRows, updateTrackerRow } from "../lib/tracker";

/**
 * A space's project tracker (TRACKER.md). Viewers read it; members and
 * owners, the client among them, change it and answer its questions.
 */
export function trackerRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "viewer");
    res.json(await trackerRows(space));
  });

  router.post("/", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    res.status(201).json(await addTrackerRow(space, req.userId, bodyOf<TrackerRowInput>(req.body)));
  });

  // The whole tracker at once: an import, or the PM agent's draft.
  router.put("/", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    res.json(await replaceTracker(space, req.userId, bodyOf<{ rows: TrackerRowInput[] }>(req.body).rows as TrackerRowInput[]));
  });

  router.put("/:rowId", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    res.json(await updateTrackerRow(space, req.userId, req.params.rowId as string, bodyOf<TrackerRowInput>(req.body)));
  });

  router.delete("/:rowId", async (req, res) => {
    const { space } = await spaceOf(req, "member");
    await deleteTrackerRow(space, req.params.rowId as string);
    res.status(204).send();
  });

  return router;
}

import { Router } from "express";
import type { TrackerRowInput } from "life-dashboard-shared-types";
import { bodyOf } from "../http/request-body";
import type { SpaceOf } from "../lib/spaces";
import { addTrackerRow, deleteTrackerRow, replaceTracker, updateTrackerRow, visibleTrackerRows } from "../lib/tracker";

/**
 * A space's project tracker (TRACKER.md). Each tab is its own section
 * (PERMISSIONS.md): people see the tabs their role can view, and change
 * the ones it can edit; the tracker lib checks each change's tab.
 */
export function trackerRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  const onSpace = (req: Parameters<SpaceOf>[0]) => spaceOf(req, "settings:view");

  router.get("/", async (req, res) => {
    const { space, role } = await onSpace(req);
    res.json(await visibleTrackerRows(space, role));
  });

  router.post("/", async (req, res) => {
    const { space, role } = await onSpace(req);
    res.status(201).json(await addTrackerRow(space, req.userId, bodyOf<TrackerRowInput>(req.body), role));
  });

  // The whole tracker at once: an import, or the PM agent's draft.
  router.put("/", async (req, res) => {
    const { space, role } = await onSpace(req);
    res.json(await replaceTracker(space, req.userId, bodyOf<{ rows: TrackerRowInput[] }>(req.body).rows as TrackerRowInput[], role));
  });

  router.put("/:rowId", async (req, res) => {
    const { space, role } = await onSpace(req);
    res.json(await updateTrackerRow(space, req.userId, req.params.rowId as string, bodyOf<TrackerRowInput>(req.body), role));
  });

  router.delete("/:rowId", async (req, res) => {
    const { space, role } = await onSpace(req);
    await deleteTrackerRow(space, req.params.rowId as string, role);
    res.status(204).send();
  });

  return router;
}

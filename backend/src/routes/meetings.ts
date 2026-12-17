import { Request, Router } from "express";
import { requireRole } from "../auth/project-access";
import { createMeetSpace, meetAccountFor } from "../google/meet";
import { badRequest, conflict } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { listMeetings, recordMeeting } from "../lib/meetings";
import type { Scope } from "../lib/scopes";
import { workspaceProjectIds } from "../lib/workspace-projects";

const TITLE_MAX = 200;

/**
 * A Workspace's Google Meet meetings (MEETINGS.md, Starting meetings):
 * everyone on it sees them; members and owners start one, made as the
 * Workspace's one connected Google account.
 */
export function meetingsRouter(scopeOf: (req: Request) => Scope): Router {
  const router = Router({ mergeParams: true });

  router.get("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "settings:view");
    res.json({ account: await meetAccountFor(scope.id), meetings: await listMeetings(scope.id) });
  });

  // { title?, projectId? } → the meeting, with its link.
  router.post("/", async (req, res) => {
    const scope = scopeOf(req);
    await requireRole(req, scope, "tasks:edit");
    const { title, projectId } = bodyOf<{ title?: unknown; projectId?: unknown }>(req.body ?? {});
    if (title !== undefined && (typeof title !== "string" || title.length > TITLE_MAX)) throw badRequest(`title must be text of at most ${TITLE_MAX} characters`);
    if (projectId !== undefined && projectId !== null && (typeof projectId !== "string" || !(await workspaceProjectIds(scope.id)).includes(projectId))) {
      throw badRequest("projectId must be one of the Workspace's Projects");
    }
    const space = await createMeetSpace(scope.id);
    if (!space) throw conflict("No Google account is connected for this Workspace's meetings yet");
    const meeting = await recordMeeting(scope.id, space, {
      title: (title as string | undefined)?.trim() || "Meeting",
      projectId: (projectId as string | null | undefined) ?? null,
      startedBy: req.userId,
    });
    res.status(201).json(meeting);
  });

  return router;
}

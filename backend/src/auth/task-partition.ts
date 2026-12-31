import { NextFunction, Request, Response } from "express";
import { projectPk, userPk } from "../db/client";
import { type ProjectRole, assertMeets } from "../lib/project-roles";
import type { TaskTarget } from "../lib/task-create";
import { COST_FIELDS } from "../lib/tasks";
import { requireProjectRole } from "./project-access";

declare module "express-serve-static-core" {
  interface Request {
    /**
     * The partition this request's tasks live in. The task routes read
     * it instead of the caller's own partition, so the same handlers can
     * serve a shared Project's tasks (see COLLABORATION.md).
     */
    taskPk: string;
    /** Set when the tasks belong to a shared Project rather than the caller. */
    sharedProjectId?: string;
    /** The caller's role over these tasks: owner of their own, or their role on the shared Project. */
    taskRole: ProjectRole;
  }
}

/** Where the request's tasks live, and who's asking. */
export function taskTargetOf(req: Request): TaskTarget {
  return { pk: req.taskPk, sharedProjectId: req.sharedProjectId, userId: req.userId, actorUserId: req.actorUserId };
}

/** For /tasks: the tasks are the user's own. Runs after requireUserId. */
export function usePersonalTasks(req: Request, _res: Response, next: NextFunction) {
  req.taskPk = userPk(req.userId);
  req.taskRole = "owner";
  next();
}

/** A task's comments: /:taskId/comments, one of them, and deciding on the manager's suggestions in one (whose changes check the role themselves). */
const COMMENT_PATH = /^\/[^/]+\/comments(\/[^/]+(\/(approve|decline|undo))?)?$/;

/**
 * For /projects/:projectId/tasks: the shared Project's tasks, read with
 * the tasks section's view and changed with its edit (PERMISSIONS.md).
 * Their costs belong to the Budget section: changing only those takes the
 * budget's edit instead (so Finance can), and changing them at all needs it.
 * Commenting takes only the view: anyone who sees a task can comment on it.
 */
export async function useSharedProjectTasks(req: Request, _res: Response, next: NextFunction) {
  const { projectId } = req.params as { projectId: string };
  const body = (req.body ?? {}) as Record<string, unknown>;
  const touchesCosts = req.method !== "GET" && COST_FIELDS.some((field) => body[field] !== undefined);
  const onlyCosts = touchesCosts && req.method === "PUT" && Object.keys(body).every((field) => (COST_FIELDS as readonly string[]).includes(field));
  const commenting = COMMENT_PATH.test(req.path);
  const role = await requireProjectRole(req, projectId, req.method === "GET" || commenting ? "tasks:view" : onlyCosts ? "budget:edit" : "tasks:edit");
  if (touchesCosts) assertMeets(role, "budget:edit");
  req.taskRole = role;
  req.taskPk = projectPk(projectId);
  req.sharedProjectId = projectId;
  next();
}

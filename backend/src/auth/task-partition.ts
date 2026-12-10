import { NextFunction, Request, Response } from "express";
import { projectPk, userPk } from "../db/client";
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
  }
}

/** For /tasks: the tasks are the user's own. Runs after requireUserId. */
export function usePersonalTasks(req: Request, _res: Response, next: NextFunction) {
  req.taskPk = userPk(req.userId);
  next();
}

/**
 * For /projects/:projectId/tasks: the shared Project's tasks. Members and
 * owners can change them; viewers can only read.
 */
export async function useSharedProjectTasks(req: Request, _res: Response, next: NextFunction) {
  const { projectId } = req.params as { projectId: string };
  await requireProjectRole(req, projectId, req.method === "GET" ? "viewer" : "member");
  req.taskPk = projectPk(projectId);
  req.sharedProjectId = projectId;
  next();
}

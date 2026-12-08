import { NextFunction, Request, Response } from "express";
import { userPk } from "../db/client";

declare module "express-serve-static-core" {
  interface Request {
    /**
     * The partition this request's tasks live in. The task routes read
     * it instead of the caller's own partition, so the same handlers can
     * serve a shared Project's tasks (see COLLABORATION.md).
     */
    taskPk: string;
  }
}

/** For /tasks: the tasks are the user's own. Runs after requireUserId. */
export function usePersonalTasks(req: Request, _res: Response, next: NextFunction) {
  req.taskPk = userPk(req.userId);
  next();
}

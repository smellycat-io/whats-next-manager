import type { NextFunction, Request, Response } from "express";
import { type TableItem, getItem, queryByPk } from "../db/client";
import { sortKeys } from "../db/keys";
import { notFound } from "../http/errors";

/**
 * The tasks in a partition, as every list, count and search reads them: a
 * task turned into an epic is kept for going back (EPICS.md, From a task)
 * but is left out everywhere.
 */
export async function queryTasks(pk: string): Promise<TableItem[]> {
  return (await queryByPk(pk, sortKeys.task.prefix)).filter((item) => !item.convertedToEpicId);
}

/**
 * A router's `:id` guard: a task turned into an epic is no longer a task to
 * read, change, comment on or claim through the task routes. Its epic's
 * routes reach it.
 */
export async function refuseConvertedTask(req: Request, _res: Response, next: NextFunction, taskId: string): Promise<void> {
  try {
    if ((await getItem(req.taskPk, sortKeys.task.for(taskId)))?.convertedToEpicId) throw notFound("Task");
    next();
  } catch (error) {
    next(error);
  }
}

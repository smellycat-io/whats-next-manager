import { AsyncLocalStorage } from "async_hooks";
import type { RequestHandler } from "express";
import { assertIsoDate } from "./request-body";

/**
 * The caller's own day (LIST.md): the web and phone apps send it as
 * `?today=YYYY-MM-DD` with what they read and save, since a sprint ends
 * at the person's midnight, never the server's. A caller that can't send
 * one, such as the Claude connector, gets the UTC day.
 */
const days = new AsyncLocalStorage<string>();

export const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);

export const useLocalDay: RequestHandler = (req, _res, next) => {
  const { today } = req.query as { today?: unknown };
  assertIsoDate(today, "today");
  days.run(today ?? utcDay(), next);
};

/** The day of the person this request is for; UTC outside a request. */
export function callerDay(): string {
  return days.getStore() ?? utcDay();
}

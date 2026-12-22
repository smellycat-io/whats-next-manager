import type { ManagerJobs } from "life-dashboard-shared-types";
import { getItem, putItem, userPk } from "../db/client";
import { tooManyRequests } from "../http/errors";

/**
 * The monthly pool of AI jobs (PRICING.md, AI jobs): file drops now, gap
 * checks and reports once they're built. Counted per person per UTC
 * calendar month on a MANAGER_JOBS#<yyyy-mm> item. Questions don't draw
 * from it, and neither do Ollama runs.
 */

/** AI jobs one person gets a month, for every account until plans exist. */
export const MONTHLY_AI_JOBS = 30;
/** A job that read more than this (input, cache reads and writes, over every round) counts once more. */
export const LONG_JOB_INPUT_TOKENS = 150_000;

/** The tokens one run read and wrote, summed over its rounds. */
export interface RunUsage {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Claude's web searches, on a desk's chats (DESKS.md, Outside research). */
  webSearches?: number;
}

const monthOf = (now: Date) => now.toISOString().slice(0, 7);
const jobsSk = (month: string) => `MANAGER_JOBS#${month}`;

async function usedIn(userId: string, month: string): Promise<number> {
  return ((await getItem(userPk(userId), jobsSk(month)))?.jobs as number | undefined) ?? 0;
}

/** The person's jobs this month. */
export async function jobsThisMonth(userId: string, now = new Date()): Promise<ManagerJobs> {
  const month = monthOf(now);
  return { month, used: await usedIn(userId, month), limit: MONTHLY_AI_JOBS };
}

/** Refuses a run that would take the person past this month's jobs. */
export async function checkJobsLeft(userId: string, jobs: number, now = new Date()): Promise<void> {
  if (jobs === 0) return;
  if ((await usedIn(userId, monthOf(now))) + jobs > MONTHLY_AI_JOBS) throw tooManyRequests("That's this month's AI jobs");
}

/** What a finished run counts: the jobs it was asked for, plus one if it ran long. */
export function jobsFor(asked: number, usage: RunUsage): number {
  if (asked === 0) return 0;
  const read = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  return read > LONG_JOB_INPUT_TOKENS ? asked + 1 : asked;
}

/**
 * Counts a finished run against the person's month and returns what it
 * counted: file drops, gap checks, and desk replies that write a report or search the web.
 */
export async function countJobs(userId: string, asked: number, usage: RunUsage, now = new Date()): Promise<number> {
  const jobs = jobsFor(asked, usage);
  if (jobs === 0) return 0;
  const month = monthOf(now);
  await putItem({ pk: userPk(userId), sk: jobsSk(month), type: "MANAGER_JOBS", jobs: (await usedIn(userId, month)) + jobs });
  return jobs;
}

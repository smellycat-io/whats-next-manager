import type { TableItem } from "../db/client";

/**
 * The models behind every space's manager on Claude (AGENT.md). Questions
 * get Haiku, for cost. A dump of notes or files to file (anything attached,
 * or a long paste) gets Sonnet, which folds long notes into a tracker more
 * faithfully, with room for more rounds of tool calls.
 */
export const MANAGER_MODEL = "claude-haiku-5-5";
export const DUMP_MODEL = "claude-sonnet-5-5";

/** A pasted message this long is a dump rather than a question. */
const DUMP_CHARS = 2_000;

export interface ModelChoice {
  model: string;
  maxToolRounds: number;
}

/**
 * The AI jobs a question asks for (PRICING.md, AI jobs): each attached file
 * is one, a long paste with none is one, and a plain question is none.
 */
export function jobsAsked(question: Record<string, unknown>): number {
  // A desk's gap check is one (DESKS.md, Cost).
  if (question.purpose === "gaps") return 1;
  const attached = ((question.attachments as unknown[] | undefined) ?? []).length;
  if (attached > 0) return attached;
  return ((question.text as string | undefined) ?? "").length > DUMP_CHARS ? 1 : 0;
}

/** A question that asks for jobs is a dump; a desk's chats are research, on Sonnet too (DESKS.md, Cost). */
export function modelFor(question: TableItem, onDesk = false): ModelChoice {
  return onDesk || jobsAsked(question) > 0 ? { model: DUMP_MODEL, maxToolRounds: 30 } : { model: MANAGER_MODEL, maxToolRounds: 8 };
}

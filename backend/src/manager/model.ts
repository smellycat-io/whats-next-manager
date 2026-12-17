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

export function modelFor(question: TableItem): ModelChoice {
  const attached = ((question.attachments as unknown[] | undefined) ?? []).length > 0;
  const dump = attached || ((question.text as string | undefined) ?? "").length > DUMP_CHARS;
  return dump ? { model: DUMP_MODEL, maxToolRounds: 30 } : { model: MANAGER_MODEL, maxToolRounds: 8 };
}

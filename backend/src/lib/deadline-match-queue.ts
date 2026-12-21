import { type TableItem, deleteItem, getItem, putItem, queryByPk, userPk } from "../db/client";
import { invokeReplyFunction } from "../manager/reply-function";
import type { ManagerSettings } from "../manager/settings";
import type { SpaceRef } from "./spaces";

/** A deadline whose tasks the manager is to match, and whose view of the space it matches from. */
export interface MatchJob {
  space: SpaceRef;
  deadlineId: string;
  userId: string;
}

/**
 * Where a deadline's matching goes (DEADLINES.md, Matching), as a reply
 * does (manager/queue.ts): to the reply function at once on Claude, or
 * into the answering Mac's queue on Ollama, keyed by the deadline so a
 * second change before the Mac gets to it makes one run, not two.
 */
const QUEUE_PREFIX = "MATCH_QUEUE#";

const keyOf = ({ space, deadlineId }: Pick<MatchJob, "space" | "deadlineId">) => `${space.kind}:${space.id}:${deadlineId}`;

export async function sendMatch(job: MatchJob, settings: ManagerSettings): Promise<void> {
  if (settings.engine === "claude") {
    // No reply function in local runs and tests; a failed hand-off shows as no longer checking after a while.
    if (process.env.MANAGER_REPLY_FUNCTION_NAME) await invokeReplyFunction({ kind: "match_deadline", ...job }).catch((error) => console.error("Couldn't ask for deadline matching", error));
    return;
  }
  if (!settings.answeredBy) throw new Error("A shared space with no owner has no Mac to match on");
  await putItem({ pk: userPk(settings.answeredBy), sk: `${QUEUE_PREFIX}${keyOf(job)}`, type: "MATCH_QUEUE", job, queuedAt: new Date().toISOString() });
}

/** The Mac's queued matching, oldest first. */
export async function queuedMatches(userId: string): Promise<{ key: string; job: MatchJob; entry: TableItem }[]> {
  return (await queryByPk(userPk(userId), QUEUE_PREFIX))
    .sort((a, b) => (a.queuedAt as string).localeCompare(b.queuedAt as string))
    .map((entry) => ({ key: entry.sk.slice(QUEUE_PREFIX.length), job: entry.job as MatchJob, entry }));
}

export async function queuedMatch(userId: string, key: string): Promise<TableItem | undefined> {
  return getItem(userPk(userId), `${QUEUE_PREFIX}${key}`);
}

export async function dequeueMatch(userId: string, key: string): Promise<void> {
  await deleteItem(userPk(userId), `${QUEUE_PREFIX}${key}`);
}

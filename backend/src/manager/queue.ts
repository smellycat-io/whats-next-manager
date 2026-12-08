import { TableItem, deleteItem, getItem, putItem, queryByPk, userPk } from "../db/client";
import type { ReplyJob } from "./conversation";
import { invokeReplyFunction } from "./reply-function";
import type { ManagerSettings } from "./settings";

/**
 * Where an unfinished reply goes: Claude's to the reply function at once;
 * Ollama's into a queue in the answering user's partition, for their Mac's
 * worker to claim (AI-MANAGER.md, Choosing the model). The queue entry is
 * keyed by the reply's message id.
 */
const QUEUE_PREFIX = "MANAGER_QUEUE#";

export async function queueReply(job: ReplyJob, messageId: string, settings: ManagerSettings): Promise<void> {
  if (settings.engine === "claude") return invokeReplyFunction(job);
  if (!settings.answeredBy) throw new Error("A shared space with no owner has no Mac to answer");
  await putItem({ pk: userPk(settings.answeredBy), sk: `${QUEUE_PREFIX}${messageId}`, type: "MANAGER_QUEUE", job, queuedAt: new Date().toISOString() });
}

/** The user's queued Ollama replies, oldest first. */
export async function queuedReplies(userId: string): Promise<TableItem[]> {
  return (await queryByPk(userPk(userId), QUEUE_PREFIX)).sort((a, b) => (a.queuedAt as string).localeCompare(b.queuedAt as string));
}

/** One queued reply's job, if it's in the user's queue. */
export async function queuedReply(userId: string, messageId: string): Promise<ReplyJob | undefined> {
  return (await getItem(userPk(userId), `${QUEUE_PREFIX}${messageId}`))?.job as ReplyJob | undefined;
}

export function messageIdOf(entry: TableItem): string {
  return entry.sk.slice(QUEUE_PREFIX.length);
}

export async function dequeueReply(userId: string, messageId: string): Promise<void> {
  await deleteItem(userPk(userId), `${QUEUE_PREFIX}${messageId}`);
}

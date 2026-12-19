import type { BackgroundJob, ReplyJob } from "./manager/conversation";
import { guessImportance } from "./manager/importance";
import { listen, sweepQuietChannels } from "./manager/listener";
import { writeReply } from "./manager/reply";

/**
 * The manager's reply function: invoked asynchronously by the API
 * (manager/reply-function.ts) for a reply to write, a new task's
 * importance to guess or an @manager to answer in #general; and every
 * two minutes by a schedule, to read #general channels that have gone
 * quiet (CHAT.md).
 */
export async function handler(job: ReplyJob | BackgroundJob): Promise<void> {
  if (!("kind" in job)) return writeReply(job);
  switch (job.kind) {
    case "guess_importance":
      return guessImportance(job.pk, job.sk);
    case "chat_answer":
      // Logged, not thrown: a retried invocation would answer twice.
      return listen({ workspaceId: job.workspaceId, ...(job.chatId ? { chatId: job.chatId } : {}) }, job.messageId).catch((error) => console.error("Answering @manager failed", error));
    case "chat_sweep":
      return sweepQuietChannels();
  }
}

import type { BackgroundJob, ReplyJob } from "./manager/conversation";
import { matchWithClaude } from "./manager/deadline-matching";
import { guessImportance } from "./manager/importance";
import { listen, sweepQuietChannels } from "./manager/listener";
import { notifyMessage } from "./notify/chat-notifications";
import { notifyTaskComment } from "./notify/task-comments";
import { notifyTaskMove } from "./notify/task-moves";
import { notifySprintPlanned } from "./notify/sprint-planned";
import { answerTaskComment } from "./manager/task-comment-answers";
import type { ChatTarget } from "./lib/chat-listening";
import { writeReply } from "./manager/reply";

const targetOf = (job: { workspaceId: string; chatId?: string }): ChatTarget => ({ workspaceId: job.workspaceId, ...(job.chatId ? { chatId: job.chatId } : {}) });

/**
 * The manager's reply function: invoked asynchronously by the API
 * (manager/reply-function.ts) for a reply to write, a new task's
 * importance to guess, a deadline's tasks to match, a chat message, comment, move or planned sprint to notify people of, or an @manager
 * to answer; and every two minutes by a schedule, to read the chats that
 * have gone quiet (CHAT.md).
 */
export async function handler(job: ReplyJob | BackgroundJob): Promise<void> {
  if (!("kind" in job)) return writeReply(job);
  switch (job.kind) {
    case "guess_importance":
      return guessImportance(job.pk, job.sk);
    case "match_deadline":
      return matchWithClaude({ space: job.space, deadlineId: job.deadlineId, userId: job.userId });
    // Logged, not thrown: a retried invocation would answer, or notify, twice.
    case "chat_answer":
      return listen(targetOf(job), job.messageId).catch((error) => console.error("Answering @manager failed", error));
    case "chat_notify":
      return notifyMessage(targetOf(job), job.messageId).catch((error) => console.error("Notifying failed", error));
    case "task_comment_notify":
      return notifyTaskComment(job.pk, job.sk).catch((error) => console.error("Notifying a comment failed", error));
    case "task_move_notify":
      return notifyTaskMove(job).catch((error) => console.error("Notifying a move failed", error));
    case "sprint_planned_notify":
      return notifySprintPlanned(job).catch((error) => console.error("Notifying a planned sprint failed", error));
    case "task_comment_answer":
      return answerTaskComment(job.pk, job.sk).catch((error) => console.error("Answering a comment failed", error));
    case "chat_sweep":
      return sweepQuietChannels();
  }
}

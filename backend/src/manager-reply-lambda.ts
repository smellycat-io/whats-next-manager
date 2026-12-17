import type { BackgroundJob, ReplyJob } from "./manager/conversation";
import { guessImportance } from "./manager/importance";
import { writeReply } from "./manager/reply";

/**
 * The manager's reply function, invoked asynchronously by the API
 * (manager/reply-function.ts): a reply to write, or a new task's
 * importance to guess.
 */
export async function handler(job: ReplyJob | BackgroundJob): Promise<void> {
  if ("kind" in job) return guessImportance(job.pk, job.sk);
  await writeReply(job);
}

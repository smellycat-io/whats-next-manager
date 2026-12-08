import { ReplyJob, writeReply } from "./manager/reply";

/** The manager's reply function, invoked asynchronously by the API (manager/queue.ts). */
export async function handler(job: ReplyJob): Promise<void> {
  await writeReply(job);
}

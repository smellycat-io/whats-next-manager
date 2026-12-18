import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import type { BackgroundJob, ReplyJob } from "./conversation";

/**
 * Hands a Claude reply to the manager's reply function
 * (MANAGER_REPLY_FUNCTION_NAME) and returns at once, so a long answer never
 * holds an API request open. Tests swap this module for one that writes
 * the reply in place.
 */
const lambda = new LambdaClient({});

/**
 * Asks the reply function to guess a new task's importance. Skipped where
 * there's no reply function (local runs and tests), and a failure only
 * means the task stays unranked, so it's logged rather than thrown.
 */
export async function askForImportanceGuess(pk: string, sk: string): Promise<void> {
  if (!process.env.MANAGER_REPLY_FUNCTION_NAME) return;
  await invokeReplyFunction({ kind: "guess_importance", pk, sk }).catch((error) => console.error("Couldn't ask for an importance guess", error));
}

export async function invokeReplyFunction(job: ReplyJob | BackgroundJob): Promise<void> {
  await lambda.send(
    new InvokeCommand({
      FunctionName: process.env.MANAGER_REPLY_FUNCTION_NAME,
      InvocationType: "Event",
      Payload: Buffer.from(JSON.stringify(job)),
    }),
  );
}

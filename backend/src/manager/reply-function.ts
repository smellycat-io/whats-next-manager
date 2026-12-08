import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import type { ReplyJob } from "./conversation";

/**
 * Hands a Claude reply to the manager's reply function
 * (MANAGER_REPLY_FUNCTION_NAME) and returns at once, so a long answer never
 * holds an API request open. Tests swap this module for one that writes
 * the reply in place.
 */
const lambda = new LambdaClient({});

export async function invokeReplyFunction(job: ReplyJob): Promise<void> {
  await lambda.send(
    new InvokeCommand({
      FunctionName: process.env.MANAGER_REPLY_FUNCTION_NAME,
      InvocationType: "Event",
      Payload: Buffer.from(JSON.stringify(job)),
    }),
  );
}

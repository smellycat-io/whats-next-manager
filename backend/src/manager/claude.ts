import Anthropic from "@anthropic-ai/sdk";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

/**
 * The Claude API client, with its key read from Secrets Manager
 * (ANTHROPIC_SECRET_ID) once per warm function, and again after Claude
 * rejects it, so a rotated key takes effect on the next reply. Tests swap
 * this module for a fake.
 */
const secrets = new SecretsManagerClient({});
let client: Promise<Anthropic> | undefined;

async function makeClient(): Promise<Anthropic> {
  const secret = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.ANTHROPIC_SECRET_ID }));
  // Filing a dump can take a few minutes of output in one call; the SDK retries twice.
  return new Anthropic({ apiKey: secret.SecretString, timeout: 5 * 60_000 });
}

/** One call to Claude, streamed so a long answer never meets a request timeout. */
export async function askClaude(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message> {
  client ??= makeClient().catch((error) => {
    client = undefined;
    throw error;
  });
  try {
    return await (await client).messages.stream(params).finalMessage();
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) client = undefined;
    throw error;
  }
}

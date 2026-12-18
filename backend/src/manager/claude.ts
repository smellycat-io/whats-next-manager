import Anthropic from "@anthropic-ai/sdk";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { MANAGER_MODEL } from "./model";

/**
 * The Claude API client, with SmellyCat iO's key read from Secrets Manager
 * (ANTHROPIC_SECRET_ID) once per warm function, and again after Claude
 * rejects it, so a rotated key takes effect on the next reply. A person's
 * own key (PRICING.md) gets a client of its own for the call. Tests swap
 * this module for a fake.
 */
const secrets = new SecretsManagerClient({});
let client: Promise<Anthropic> | undefined;

// Filing a dump can take a few minutes of output in one call; the SDK retries twice.
const clientFor = (apiKey: string | undefined) => new Anthropic({ apiKey, timeout: 5 * 60_000 });

async function makeClient(): Promise<Anthropic> {
  const secret = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.ANTHROPIC_SECRET_ID }));
  return clientFor(secret.SecretString);
}

async function ourClient(): Promise<Anthropic> {
  client ??= makeClient().catch((error) => {
    client = undefined;
    throw error;
  });
  return client;
}

/**
 * One call to Claude, streamed so a long answer never meets a request
 * timeout. On `ownKey` when given; never falls back to ours.
 */
export async function askClaude(params: Anthropic.MessageCreateParamsNonStreaming, ownKey?: string): Promise<Anthropic.Message> {
  if (ownKey) return clientFor(ownKey).messages.stream(params).finalMessage();
  try {
    return await (await ourClient()).messages.stream(params).finalMessage();
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) client = undefined;
    throw error;
  }
}

/** Whether Anthropic accepts a key: one free lookup of the manager's model. */
export async function checkAnthropicKey(apiKey: string): Promise<boolean> {
  try {
    await new Anthropic({ apiKey, maxRetries: 0, timeout: 10_000 }).models.retrieve(MANAGER_MODEL);
    return true;
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return false;
    throw error;
  }
}

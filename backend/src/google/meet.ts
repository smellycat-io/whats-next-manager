import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

/**
 * Google Meet through one Google account per What's Next Workspace
 * (MEETINGS.md, Starting meetings). The OAuth client and each Workspace's
 * account, with its refresh token, are one JSON secret
 * (GOOGLE_MEET_SECRET_ID), set by scripts/connect-google-meet.mjs; it's
 * read again every 5 minutes. Tests swap this module for a fake.
 */
interface MeetSecret {
  clientId: string;
  clientSecret: string;
  /** By What's Next Workspace id: the Google account its meetings are made as. */
  accounts: Record<string, { email: string; refreshToken: string }>;
}

export interface MeetSpace {
  /** Google's name for it, `spaces/<id>`. */
  name: string;
  meetingUri: string;
  meetingCode: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SPACES_URL = "https://meet.googleapis.com/v2/spaces";
// Anyone with the link joins without knocking: the account that makes the
// meeting is never in it to let people in, and only the Workspace's people
// are given the link.
const ACCESS_TYPE = "OPEN";

// Re-read this often, so a newly connected account works without a redeploy.
const SECRET_FRESH_MS = 5 * 60 * 1000;

const secrets = new SecretsManagerClient({});
let loaded: Promise<MeetSecret | null> | undefined;
let loadedAt = 0;

async function readSecret(): Promise<MeetSecret | null> {
  const secretId = process.env.GOOGLE_MEET_SECRET_ID;
  if (!secretId) return null;
  const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }));
  if (!SecretString) return null;
  let parsed: Partial<MeetSecret>;
  try {
    parsed = JSON.parse(SecretString) as Partial<MeetSecret>;
  } catch {
    // Still the random value Secrets Manager starts a new secret with: nothing connected yet.
    return null;
  }
  return parsed.clientId && parsed.clientSecret ? { clientId: parsed.clientId, clientSecret: parsed.clientSecret, accounts: parsed.accounts ?? {} } : null;
}

function meetSecret(): Promise<MeetSecret | null> {
  if (Date.now() - loadedAt > SECRET_FRESH_MS) loaded = undefined;
  if (!loaded) loadedAt = Date.now();
  loaded ??= readSecret().catch((error) => {
    loaded = undefined;
    throw error;
  });
  return loaded;
}

/** The Google account a Workspace's meetings are made as, or null when none is connected. */
export async function meetAccountFor(workspaceId: string): Promise<string | null> {
  return (await meetSecret())?.accounts[workspaceId]?.email ?? null;
}

async function accessToken(secret: MeetSecret, refreshToken: string): Promise<string> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: secret.clientId, client_secret: secret.clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!response.ok) {
    // A revoked or expired grant: read the secret again next time, in case it's been reconnected.
    loaded = undefined;
    throw new Error(`Google refused the Meet account's token (${response.status})`);
  }
  return ((await response.json()) as { access_token: string }).access_token;
}

/** Makes a Meet as the Workspace's Google account; null when it has none. */
export async function createMeetSpace(workspaceId: string): Promise<MeetSpace | null> {
  const secret = await meetSecret();
  const account = secret?.accounts[workspaceId];
  if (!secret || !account) return null;
  const response = await fetch(SPACES_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(secret, account.refreshToken)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ config: { accessType: ACCESS_TYPE } }),
  });
  if (!response.ok) throw new Error(`Google Meet didn't make the meeting (${response.status}): ${await response.text()}`);
  const space = (await response.json()) as MeetSpace;
  return { name: space.name, meetingUri: space.meetingUri, meetingCode: space.meetingCode };
}

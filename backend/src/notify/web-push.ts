import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { WebPushError, sendNotification } from "web-push";
import type { PushDevice } from "../lib/push-devices";

/**
 * Sending browser notifications (Web Push). The signing keys (VAPID) are
 * in Secrets Manager, set by scripts/set-web-push-keys.sh; until they're
 * set, nothing is sent and the apps don't offer desktop notifications.
 */

interface WebPushKeys {
  publicKey: string;
  privateKey: string;
  /** Who push services contact about our sending: a mailto: or https: address. */
  subject: string;
}

const secrets = new SecretsManagerClient({});
let loaded: Promise<WebPushKeys | null> | undefined;

async function readKeys(): Promise<WebPushKeys | null> {
  const secretId = process.env.WEB_PUSH_SECRET_ID;
  if (!secretId) return null;
  const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }));
  try {
    const keys = JSON.parse(SecretString ?? "") as Partial<WebPushKeys>;
    return keys.publicKey && keys.privateKey && keys.subject ? (keys as WebPushKeys) : null;
  } catch {
    // Still the random value Secrets Manager starts a new secret with.
    return null;
  }
}

/** The keys, read once they're set; until then each call looks again, so setting them needs no redeploy. */
export function webPushKeys(): Promise<WebPushKeys | null> {
  loaded ??= readKeys().then(
    (keys) => {
      if (!keys) loaded = undefined;
      return keys;
    },
    (error) => {
      loaded = undefined;
      throw error;
    },
  );
  return loaded;
}

/** What a notification shows, and the app address it opens. */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  /** Notifications with the same tag replace each other: one per chat. */
  tag: string;
}

/** Sends to one device; returns false when its push service says it's gone, so it can be removed. */
export async function sendWebPush(device: PushDevice, message: PushMessage): Promise<boolean> {
  const keys = await webPushKeys();
  if (!keys) return true;
  try {
    await sendNotification(device.subscription, JSON.stringify(message), { vapidDetails: keys, TTL: 60 * 60 });
    return true;
  } catch (error) {
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return false;
    throw error;
  }
}

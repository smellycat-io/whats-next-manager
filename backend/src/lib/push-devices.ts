import { createHash } from "crypto";
import { type TableItem, deleteItem, putItem, queryByPk, userPk } from "../db/client";
import { badRequest } from "../http/errors";

/**
 * The devices a person gets notifications on (CHAT.md, Notifications):
 * one PUSH_TOKEN item each in their partition. Only browsers (Web Push)
 * so far; phones (Expo) join them with the app's own build.
 */

const PREFIX = "PUSH_TOKEN#";

/** A browser's push subscription, as PushSubscription.toJSON() gives it. */
export interface WebSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushDevice {
  id: string;
  subscription: WebSubscription;
}

function subscriptionFrom(value: unknown): WebSubscription {
  const subscription = value as Partial<WebSubscription> | undefined;
  const endpoint = subscription?.endpoint;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || typeof subscription?.keys?.p256dh !== "string" || typeof subscription.keys.auth !== "string") {
    throw badRequest("subscription must be a browser push subscription");
  }
  return { endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } };
}

/** A device's id comes from its push address, so turning notifications on again in the same browser replaces it. */
const idOf = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

const toDevice = (item: TableItem): PushDevice => ({ id: item.sk.slice(PREFIX.length), subscription: item.subscription as WebSubscription });

export async function addWebDevice(userId: string, rawSubscription: unknown): Promise<{ id: string }> {
  const subscription = subscriptionFrom(rawSubscription);
  const id = idOf(subscription.endpoint);
  await putItem({ pk: userPk(userId), sk: `${PREFIX}${id}`, type: "PUSH_TOKEN", kind: "web", subscription, addedAt: new Date().toISOString() });
  return { id };
}

export async function removeDevice(userId: string, deviceId: string): Promise<void> {
  await deleteItem(userPk(userId), `${PREFIX}${deviceId}`);
}

export async function devicesOf(userId: string): Promise<PushDevice[]> {
  return (await queryByPk(userPk(userId), PREFIX)).map(toDevice);
}

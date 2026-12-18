import type { OwnKey } from "life-dashboard-shared-types";
import { getItem, putItem, updateItem, userPk } from "../db/client";
import { SETTINGS_SK } from "../db/keys";
import { badRequest } from "../http/errors";
import { checkAnthropicKey } from "../manager/claude";
import { decryptSecret, encryptSecret } from "./token-crypto";

/**
 * A person's own Anthropic API key (PRICING.md, Pro with your own key),
 * kept KMS-encrypted on their SETTINGS item. Their Claude replies run on
 * it, uncounted. The key itself never leaves the backend: the API shows
 * only its last 4 characters.
 */

const PURPOSE = "anthropic-api-key";
const KEY_MAX_CHARS = 300;

export async function ownKeyView(userId: string): Promise<OwnKey> {
  const settings = await getItem(userPk(userId), SETTINGS_SK);
  return { last4: (settings?.anthropicKeyLast4 as string | undefined) ?? null };
}

export async function hasOwnKey(userId: string): Promise<boolean> {
  return (await ownKeyView(userId)).last4 !== null;
}

/** The person's key, decrypted, or null with none saved. */
export async function ownKeyOf(userId: string): Promise<string | null> {
  const encrypted = (await getItem(userPk(userId), SETTINGS_SK))?.anthropicKey as string | undefined;
  return encrypted ? decryptSecret(encrypted, { userId, purpose: PURPOSE }) : null;
}

/** Checks the key with Anthropic once, then saves it encrypted; a key Anthropic rejects is refused. */
export async function saveOwnKey(userId: string, value: unknown): Promise<OwnKey> {
  const key = typeof value === "string" ? value.trim() : "";
  if (!key || key.length > KEY_MAX_CHARS || /\s/.test(key)) throw badRequest("Paste an Anthropic API key");
  if (!(await checkAnthropicKey(key))) throw badRequest("Anthropic refused that key");
  const pk = userPk(userId);
  const fields = { anthropicKey: await encryptSecret(key, { userId, purpose: PURPOSE }), anthropicKeyLast4: key.slice(-4) };
  if (!(await updateItem(pk, SETTINGS_SK, fields))) await putItem({ pk, sk: SETTINGS_SK, type: "SETTINGS", ...fields });
  return { last4: fields.anthropicKeyLast4 };
}

export async function removeOwnKey(userId: string): Promise<OwnKey> {
  await updateItem(userPk(userId), SETTINGS_SK, { anthropicKey: null, anthropicKeyLast4: null });
  return { last4: null };
}

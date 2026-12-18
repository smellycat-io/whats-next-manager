import type { SecretContext } from "../lib/token-crypto";

/** A stand-in for KMS in tests: reversible, and bound to its context like the real one. */
export async function encryptSecret(plaintext: string, { userId, purpose }: SecretContext): Promise<string> {
  return Buffer.from(JSON.stringify({ userId, purpose, plaintext })).toString("base64");
}

export async function decryptSecret(ciphertext: string, { userId, purpose }: SecretContext): Promise<string> {
  const sealed = JSON.parse(Buffer.from(ciphertext, "base64").toString("utf8"));
  if (sealed.userId !== userId || sealed.purpose !== purpose) throw new Error("InvalidCiphertextException");
  return sealed.plaintext;
}

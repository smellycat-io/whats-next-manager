import { DecryptCommand, EncryptCommand, KMSClient } from "@aws-sdk/client-kms";

/**
 * Encrypts and decrypts per-user secrets with the shared KMS key
 * (TOKEN_KEY_ID; ARCHITECTURE.md, Google Calendar token handling): an
 * Anthropic API key now, Google refresh tokens later. Each secret is bound
 * to its user and purpose through the encryption context, so a ciphertext
 * copied onto another user's record won't decrypt. Tests swap this module
 * for a fake.
 */
const kms = new KMSClient({});

export interface SecretContext {
  userId: string;
  purpose: string;
}

const contextOf = ({ userId, purpose }: SecretContext) => ({ userId, purpose });

/** The secret, encrypted, as base64. */
export async function encryptSecret(plaintext: string, context: SecretContext): Promise<string> {
  const result = await kms.send(new EncryptCommand({ KeyId: process.env.TOKEN_KEY_ID, Plaintext: Buffer.from(plaintext, "utf8"), EncryptionContext: contextOf(context) }));
  return Buffer.from(result.CiphertextBlob!).toString("base64");
}

export async function decryptSecret(ciphertext: string, context: SecretContext): Promise<string> {
  const result = await kms.send(new DecryptCommand({ CiphertextBlob: Buffer.from(ciphertext, "base64"), EncryptionContext: contextOf(context) }));
  return Buffer.from(result.Plaintext!).toString("utf8");
}

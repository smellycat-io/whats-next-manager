import { DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand, NotFound, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * The private bucket for files uploaded to a Drive (AI-MANAGER.md,
 * Storage). Browsers upload and download straight to and from S3 through
 * short-lived presigned URLs, so file bytes never pass through the Lambda.
 * Tests swap this module for test-support/fake-files.ts.
 */
const s3 = new S3Client({});
const BUCKET = process.env.FILES_BUCKET_NAME ?? "";

const UPLOAD_URL_SECONDS = 15 * 60;
const DOWNLOAD_URL_SECONDS = 5 * 60;
// Deleted together at most this many per request (S3's limit).
const DELETE_BATCH = 1000;

/** A file's object key. Item ids are unique, so a file keeps its key when its Drive moves partitions. */
export function fileKey(itemId: string): string {
  return `drive/${itemId}`;
}

/** A URL the browser PUTs the file to, sending this Content-Type. */
export function uploadUrl(key: string, mimeType: string): Promise<string> {
  return getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: mimeType }), { expiresIn: UPLOAD_URL_SECONDS });
}

/** A URL to open the file: shown in the browser when `inline`, otherwise saved under its name. */
export function downloadUrl(key: string, fileName: string, inline: boolean): Promise<string> {
  const disposition = `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fileName)}`;
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key, ResponseContentDisposition: disposition }), {
    expiresIn: DOWNLOAD_URL_SECONDS,
  });
}

/** The stored object's size in bytes, or null if nothing has been uploaded. */
export async function storedSize(key: string): Promise<number | null> {
  try {
    return (await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))).ContentLength ?? 0;
  } catch (error) {
    if (error instanceof NotFound) return null;
    throw error;
  }
}

/** A stored file's bytes, for the AI manager to read. */
export async function readFile(key: string): Promise<Uint8Array> {
  const object = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  if (!object.Body) throw new Error(`${key} has no body`);
  return object.Body.transformToByteArray();
}

/** Stores a file the server made, such as one unzipped by the AI manager. */
export async function writeFile(key: string, bytes: Uint8Array, mimeType: string): Promise<void> {
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: bytes, ContentType: mimeType }));
}

export async function deleteFiles(keys: string[]): Promise<void> {
  for (let start = 0; start < keys.length; start += DELETE_BATCH) {
    const batch = keys.slice(start, start + DELETE_BATCH);
    await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }));
  }
}

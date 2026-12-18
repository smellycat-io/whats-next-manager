/** An in-memory stand-in for storage/files.ts: `vi.mock("../storage/files", () => import("../test-support/fake-files"))`. */
const stored = new Map<string, number>();
const contents = new Map<string, Uint8Array>();

export function resetFiles(): void {
  stored.clear();
  contents.clear();
}

/** What a browser's upload to the presigned URL would leave behind; `content` when a test reads it back. */
export function putFile(key: string, size: number, content?: Uint8Array): void {
  stored.set(key, size);
  if (content) contents.set(key, content);
}

export async function readFile(key: string): Promise<Uint8Array> {
  const content = contents.get(key);
  if (!content) throw new Error(`${key} has no content`);
  return content;
}

export async function writeFile(key: string, bytes: Uint8Array): Promise<void> {
  putFile(key, bytes.length, bytes);
}

export function storedKeys(): string[] {
  return [...stored.keys()].sort();
}

export function fileKey(itemId: string): string {
  return `drive/${itemId}`;
}

export async function uploadUrl(key: string, mimeType: string): Promise<string> {
  return `https://files.test/${key}?put&type=${encodeURIComponent(mimeType)}`;
}

export async function downloadUrl(key: string, fileName: string, inline: boolean): Promise<string> {
  return `https://files.test/${key}?get&name=${encodeURIComponent(fileName)}&${inline ? "inline" : "attachment"}`;
}

export async function storedSize(key: string): Promise<number | null> {
  return stored.get(key) ?? null;
}

export async function deleteFiles(keys: string[]): Promise<void> {
  keys.forEach((key) => {
    stored.delete(key);
    contents.delete(key);
  });
}

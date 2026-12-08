/** An in-memory stand-in for storage/files.ts: `vi.mock("../storage/files", () => import("../test-support/fake-files"))`. */
const stored = new Map<string, number>();

export function resetFiles(): void {
  stored.clear();
}

/** What a browser's upload to the presigned URL would leave behind. */
export function putFile(key: string, size: number): void {
  stored.set(key, size);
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
  keys.forEach((key) => stored.delete(key));
}

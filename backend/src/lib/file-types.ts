import { inflateRawSync } from "zlib";
import type { InflateRaw } from "life-dashboard-task-rules";

/** File types the manager reads or unzips (AI-MANAGER.md, Reading documents). */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const TEXT_TYPE = /^(text\/|application\/(json|xml|csv))/;
/** Browsers on Windows send the second for .zip files. */
export const ZIP_TYPES = ["application/zip", "application/x-zip-compressed"];

const BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  docx: WORD_TYPE,
  xlsx: XLSX_TYPE,
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword",
  xls: "application/vnd.ms-excel",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  html: "text/html",
  json: "application/json",
  xml: "application/xml",
  zip: "application/zip",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

/** A file's type from its name's extension, as a browser would guess it on upload. */
export function mimeTypeOf(fileName: string): string {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase() ?? "";
  return BY_EXTENSION[extension] ?? "application/octet-stream";
}

/** Inflates a zip entry, refusing to make more than the zip says it holds. */
export const inflateRaw: InflateRaw = async (bytes, size) => new Uint8Array(inflateRawSync(bytes, { maxOutputLength: Math.max(size, 1) }));

import { readXlsxSheets, type Sheet } from "life-dashboard-task-rules";

/** Reads an .xlsx file's sheets as text, inflating with the browser's own DecompressionStream. */
export async function readXlsx(file: Blob): Promise<Sheet[]> {
  return readXlsxSheets(new Uint8Array(await file.arrayBuffer()), inflate);
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

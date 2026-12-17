import type { Sheet } from "life-dashboard-task-rules";

/**
 * Reads an .xlsx file's sheets as text, with only what the browser has: an
 * .xlsx is a zip of XML files. Enough for importing a tracker; formulas
 * come through as their last saved values.
 */
export async function readXlsx(file: Blob): Promise<Sheet[]> {
  const files = await unzip(new Uint8Array(await file.arrayBuffer()));
  const xml = (path: string) => {
    const bytes = files.get(path);
    return bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml") : null;
  };

  const shared = [...(xml("xl/sharedStrings.xml")?.getElementsByTagName("si") ?? [])].map(textOf);
  const rels = new Map(
    [...(xml("xl/_rels/workbook.xml.rels")?.getElementsByTagName("Relationship") ?? [])].map((rel) => [rel.getAttribute("Id"), rel.getAttribute("Target") ?? ""]),
  );
  const sheets: Sheet[] = [];
  for (const sheet of xml("xl/workbook.xml")?.getElementsByTagName("sheet") ?? []) {
    const target = rels.get(sheet.getAttribute("r:id")) ?? "";
    const doc = xml(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (!doc) continue;
    const rows: string[][] = [];
    for (const row of doc.getElementsByTagName("row")) {
      const cells: string[] = [];
      for (const cell of row.getElementsByTagName("c")) {
        const index = columnIndex(cell.getAttribute("r") ?? "A");
        const type = cell.getAttribute("t");
        const value = cell.getElementsByTagName("v")[0]?.textContent ?? "";
        cells[index] = type === "s" ? (shared[Number(value)] ?? "") : type === "inlineStr" ? textOf(cell) : type === "b" ? (value === "1" ? "TRUE" : "FALSE") : value;
      }
      rows[Number(row.getAttribute("r") ?? rows.length + 1) - 1] = Array.from(cells, (cell) => cell ?? "");
    }
    sheets.push({ name: sheet.getAttribute("name") ?? "", rows: Array.from(rows, (row) => row ?? []) });
  }
  return sheets;
}

/** A shared or inline string's text, joining its rich-text runs. */
function textOf(node: Element): string {
  return [...node.getElementsByTagName("t")].map((t) => t.textContent ?? "").join("");
}

/** "C12" → 2. */
function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/.exec(reference)?.[0] ?? "A";
  return [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/** The zip's files by path, from its central directory; entries are stored or deflated. */
async function unzip(data: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("That isn't an .xlsx file");
  const count = view.getUint16(end + 10, true);
  let entry = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(entry + 10, true);
    const compressedSize = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const extraLength = view.getUint16(entry + 30, true);
    const commentLength = view.getUint16(entry + 32, true);
    const local = view.getUint32(entry + 42, true);
    const name = new TextDecoder().decode(data.subarray(entry + 46, entry + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const compressed = data.subarray(start, start + compressedSize);
    files.set(name, method === 0 ? compressed : await inflate(compressed));
    entry += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

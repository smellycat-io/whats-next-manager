import type { Sheet } from "./tracker-import";

/** Inflates raw-deflate bytes: DecompressionStream in a browser, zlib on the server. */
export type InflateRaw = (bytes: Uint8Array) => Promise<Uint8Array>;

/**
 * Reads an .xlsx file's sheets as text cells. An .xlsx is a zip of XML
 * files; this reads that XML with patterns rather than a parser, so it runs
 * the same in the browser and on the server with no spreadsheet library.
 * Formulas come through as their last saved values.
 */
export async function readXlsxSheets(data: Uint8Array, inflateRaw: InflateRaw): Promise<Sheet[]> {
  const files = await unzip(data, inflateRaw);
  const xml = (path: string) => {
    const bytes = files.get(path);
    return bytes ? new TextDecoder().decode(bytes) : "";
  };

  const shared = elements(xml("xl/sharedStrings.xml"), "si").map(({ body }) => textOf(body));
  const rels = new Map(elements(xml("xl/_rels/workbook.xml.rels"), "Relationship").map(({ attributes }) => [attributes.Id, attributes.Target ?? ""]));
  const sheets: Sheet[] = [];
  for (const { attributes } of elements(xml("xl/workbook.xml"), "sheet")) {
    const target = rels.get(attributes["r:id"]) ?? "";
    const doc = xml(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (!doc) continue;
    const rows: string[][] = [];
    for (const row of elements(doc, "row")) {
      const cells: string[] = [];
      for (const cell of elements(row.body, "c")) {
        const type = cell.attributes.t;
        const value = decode(/<v>([\s\S]*?)<\/v>/.exec(cell.body)?.[1] ?? "");
        cells[columnIndex(cell.attributes.r ?? "A")] =
          type === "s" ? (shared[Number(value)] ?? "") : type === "inlineStr" ? textOf(cell.body) : type === "b" ? (value === "1" ? "TRUE" : "FALSE") : value;
      }
      rows[Number(row.attributes.r ?? rows.length + 1) - 1] = Array.from(cells, (cell) => cell ?? "");
    }
    sheets.push({ name: decode(attributes.name ?? ""), rows: Array.from(rows, (row) => row ?? []) });
  }
  return sheets;
}

/** A workbook as plain text, one tab-separated block per sheet, for a model to read. */
export function sheetsAsText(sheets: Sheet[]): string {
  return sheets
    .map(({ name, rows }) => [`## Sheet: ${name}`, ...rows.filter((row) => row.some(Boolean)).map((row) => row.map((cell) => cell.replace(/\s+/g, " ")).join("\t"))].join("\n"))
    .join("\n\n");
}

interface Element {
  attributes: Record<string, string>;
  body: string;
}

/** Every `<tag …>…</tag>` or `<tag …/>` in the XML, with its attributes and inner XML. */
function elements(xml: string, tag: string): Element[] {
  const pattern = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, "g");
  return [...xml.matchAll(pattern)].map((match) => ({
    attributes: Object.fromEntries([...match[1].matchAll(/([\w:]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])),
    body: match[2] ?? "",
  }));
}

/** A shared or inline string's text, joining its rich-text runs. */
function textOf(xml: string): string {
  return [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decode(match[1])).join("");
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (entity, code: string) =>
    code[0] === "#" ? String.fromCodePoint(code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1))) : (ENTITIES[code] ?? entity),
  );
}

/** "C12" → 2. */
function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/.exec(reference)?.[0] ?? "A";
  return [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/** The zip's files by path, from its central directory; entries are stored or deflated. */
async function unzip(data: Uint8Array, inflateRaw: InflateRaw): Promise<Map<string, Uint8Array>> {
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
    files.set(name, method === 0 ? compressed : await inflateRaw(compressed));
    entry += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

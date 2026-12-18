/**
 * Inflates raw-deflate bytes: DecompressionStream in a browser, zlib on the
 * server. `size` is what the zip says the result is; an inflater should
 * refuse to make more than that.
 */
export type InflateRaw = (bytes: Uint8Array, size: number) => Promise<Uint8Array>;

/** One file in a zip, read only when asked, so its sizes can be checked first. */
export interface ZipEntry {
  /** Its path inside the zip, folders split by "/". Folders themselves end in "/". */
  path: string;
  /** Its size once unzipped, as the zip says. */
  size: number;
  read: () => Promise<Uint8Array>;
}

/** A zip this can't read: not a zip, encrypted, Zip64 or squeezed some other way. */
export class ZipError extends Error {}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const STORED = 0;
const DEFLATED = 8;
const ZIP64_MARK = 0xffffffff;

/**
 * A zip's entries, from its central directory. Entries are stored or
 * deflated, as nearly every zip's are; encrypted and Zip64 zips are refused.
 */
export function zipEntries(data: Uint8Array, inflateRaw: InflateRaw): ZipEntry[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const within = (offset: number, length: number) => {
    if (offset < 0 || offset + length > data.length) throw new ZipError("That zip is damaged");
  };
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new ZipError("That isn't a zip file");
  const count = view.getUint16(end + 10, true);
  let entry = view.getUint32(end + 16, true);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    within(entry, 46);
    if (view.getUint32(entry, true) !== DIRECTORY_ENTRY) throw new ZipError("That zip is damaged");
    const encrypted = (view.getUint16(entry + 8, true) & 1) === 1;
    const method = view.getUint16(entry + 10, true);
    const compressedSize = view.getUint32(entry + 20, true);
    const size = view.getUint32(entry + 24, true);
    const nameLength = view.getUint16(entry + 28, true);
    const extraLength = view.getUint16(entry + 30, true);
    const commentLength = view.getUint16(entry + 32, true);
    const local = view.getUint32(entry + 42, true);
    within(entry + 46, nameLength);
    const path = new TextDecoder().decode(data.subarray(entry + 46, entry + 46 + nameLength));
    if (encrypted) throw new ZipError(`${path} is password-protected`);
    if (compressedSize === ZIP64_MARK || size === ZIP64_MARK || local === ZIP64_MARK) throw new ZipError("That zip is too big to open (Zip64)");
    if (method !== STORED && method !== DEFLATED) throw new ZipError(`${path} is compressed in a way this can't open`);
    entries.push({
      path,
      size,
      read: async () => {
        within(local, 30);
        if (view.getUint32(local, true) !== LOCAL_HEADER) throw new ZipError("That zip is damaged");
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        within(start, compressedSize);
        const compressed = data.subarray(start, start + compressedSize);
        const bytes = method === STORED ? compressed : await inflateRaw(compressed, size);
        if (bytes.length !== size) throw new ZipError(`${path} is damaged`);
        return bytes;
      },
    });
    entry += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Every file in a zip by path, for small zips such as an .xlsx. */
export async function unzip(data: Uint8Array, inflateRaw: InflateRaw): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const entry of zipEntries(data, inflateRaw)) if (!entry.path.endsWith("/")) files.set(entry.path, await entry.read());
  return files;
}

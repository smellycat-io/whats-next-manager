import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { unzip, zipEntries, ZipError } from "./zip";

const inflate = async (bytes: Uint8Array, size: number) => new Uint8Array(inflateRawSync(bytes, { maxOutputLength: Math.max(size, 1) }));

/** A zip of these files, deflated unless `stored`; `flags` goes on every entry. */
function zipOf(files: Record<string, string>, { stored = false, flags = 0 } = {}): Uint8Array {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path);
    const raw = Buffer.from(text);
    const body = stored ? raw : deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    directory.push(entry, name);
    offset += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, dir, end]));
}

describe("zips", () => {
  it("list their entries with sizes, and read each when asked", async () => {
    const entries = zipEntries(zipOf({ "notes/": "", "notes/a.txt": "hello", "b.md": "# Hi" }), inflate);
    expect(entries.map(({ path, size }) => [path, size])).toEqual([["notes/", 0], ["notes/a.txt", 5], ["b.md", 4]]);
    expect(new TextDecoder().decode(await entries[1].read())).toBe("hello");
    expect([...(await unzip(zipOf({ "x.txt": "stored" }, { stored: true }), inflate)).keys()]).toEqual(["x.txt"]);
  });

  it("refuse what isn't a zip, and password-protected zips", () => {
    expect(() => zipEntries(new TextEncoder().encode("not a zip"), inflate)).toThrow(ZipError);
    expect(() => zipEntries(zipOf({ "secret.txt": "x" }, { flags: 1 }), inflate)).toThrow("password-protected");
  });
});

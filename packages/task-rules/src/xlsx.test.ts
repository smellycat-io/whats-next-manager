import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { trackerRowsFromSheets } from "./tracker-import";
import { readXlsxSheets, sheetsAsText } from "./xlsx";

const fixture = new Uint8Array(readFileSync(new URL("./__fixtures__/tracker.xlsx", import.meta.url)));
const inflate = async (bytes: Uint8Array, size: number) => new Uint8Array(inflateRawSync(bytes, { maxOutputLength: Math.max(size, 1) }));

describe("readXlsxSheets", () => {
  it("reads each sheet's cells as text, decoding entities, numbers and booleans", async () => {
    const [programs, assets] = await readXlsxSheets(fixture, inflate);
    expect(programs.name).toBe("Programs");
    expect(programs.rows[1].slice(0, 3)).toEqual(["Harbor mural", "WHO PAYS FOR PAINT?", "A mural & a <launch> party"]);
    expect(programs.rows[3]).toEqual(["Led by PIN"]);
    expect(assets.rows[1][3]).toBe("800000");
    expect(assets.rows[2]).toEqual(["Flag", "", "", "TRUE"]);
  });

  it("feeds the tracker import", async () => {
    const rows = trackerRowsFromSheets(await readXlsxSheets(fixture, inflate));
    expect(rows.map((row) => [row.tab, row.ledBy ?? null, row.cells?.name])).toEqual([
      ["programs", null, "Harbor mural"],
      ["programs", "PIN", "Youth podcast"],
      ["assets", null, "Sculpture"],
      ["assets", null, "Flag"],
    ]);
  });

  it("refuses a file that isn't a zip", async () => {
    await expect(readXlsxSheets(new TextEncoder().encode("hello, not a spreadsheet"), inflate)).rejects.toThrow("isn't an .xlsx");
  });
});

describe("sheetsAsText", () => {
  it("writes one tab-separated block per sheet, skipping blank rows", () => {
    expect(sheetsAsText([{ name: "S", rows: [["a", "b\nc"], [], ["d"]] }])).toBe("## Sheet: S\na\tb c\nd");
  });
});

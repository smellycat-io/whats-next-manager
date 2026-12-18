import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = join(import.meta.dirname, "..");
const RAW_HEADING = /<h[123][\s>]/;

function tsxFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return tsxFiles(path);
    return entry.name.endsWith(".tsx") && entry.name !== "Heading.tsx" ? [path] : [];
  });
}

describe("headings", () => {
  it("all go through Heading, so the brand apostrophe is applied", () => {
    const raw = tsxFiles(SOURCE).filter((path) => RAW_HEADING.test(readFileSync(path, "utf8")));
    expect(raw.map((path) => relative(SOURCE, path)), "Use <Heading> from layout/Heading so the brand apostrophe is applied.").toEqual([]);
  });
});

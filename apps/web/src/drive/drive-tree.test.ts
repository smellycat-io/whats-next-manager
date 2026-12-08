import type { DriveItem } from "life-dashboard-shared-types";
import { describe, expect, it } from "vitest";
import { childrenOf, moveTargets, pathTo } from "./drive-tree";

const item = (id: string, kind: DriveItem["kind"], parentId: string | null = null): DriveItem => ({
  id,
  kind,
  name: id,
  parentId,
  createdBy: "me",
  createdAt: "",
  updatedBy: "me",
  updatedAt: "",
});

const items = [item("notes", "note"), item("b-folder", "folder"), item("a-folder", "folder"), item("inner", "folder", "a-folder"), item("deep", "note", "inner")];

describe("the Drive's folder tree", () => {
  it("lists a folder's items, folders first, then by name", () => {
    expect(childrenOf(items, null).map((i) => i.id)).toEqual(["a-folder", "b-folder", "notes"]);
    expect(childrenOf(items, "inner").map((i) => i.id)).toEqual(["deep"]);
  });

  it("finds the path down to a folder", () => {
    expect(pathTo(items, "inner").map((i) => i.id)).toEqual(["a-folder", "inner"]);
    expect(pathTo(items, null)).toEqual([]);
  });

  it("offers moves anywhere but into itself or where it already is", () => {
    expect(moveTargets(items, items[2]).map((t) => t.label)).toEqual(["b-folder"]);
    expect(moveTargets(items, items[4]).map((t) => t.label)).toEqual(["a-folder", "b-folder"]);
  });
});

describe("sizeLabel", () => {
  it("reads like a file size", async () => {
    const { sizeLabel } = await import("./DriveRow");
    expect([500, 840_000, 3_565_158].map(sizeLabel)).toEqual(["500 B", "820 KB", "3.4 MB"]);
  });
});

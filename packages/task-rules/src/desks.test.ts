import { describe, expect, it } from "vitest";
import type { DriveItem, Task } from "life-dashboard-shared-types";
import { deskReports, deskTasks, openTasksLine } from "./desks";

const task = (id: string, name: string, deskId: string | null, completed = false) => ({ id, name, deskId, completed }) as Task;
const item = (id: string, kind: DriveItem["kind"], parentId: string | null, createdAt: string) => ({ id, kind, name: id, parentId, createdAt }) as DriveItem;

describe("deskTasks", () => {
  it("keeps the desk's own, open ones first, then by name", () => {
    const tasks = [task("a", "Pick the state", "trust", true), task("b", "Draft the agreement", "trust"), task("c", "Close the books", "accounting"), task("d", "Ask trustees", "trust")];
    expect(deskTasks({ id: "trust" }, tasks).map((each) => each.id)).toEqual(["d", "b", "a"]);
  });
});

describe("deskReports", () => {
  it("lists the notes in the desk's folder, newest first", () => {
    const items = [item("old", "note", "f", "2026-12-04"), item("new", "note", "f", "2026-12-16"), item("sub", "folder", "f", "2026-12-17"), item("elsewhere", "note", null, "2026-12-18")];
    expect(deskReports({ folderId: "f" }, items).map((each) => each.id)).toEqual(["new", "old"]);
    expect(deskReports({ folderId: null }, items)).toEqual([]);
  });
});

describe("openTasksLine", () => {
  it("counts them", () => {
    expect(openTasksLine({ openTasks: 1 })).toBe("1 open task");
    expect(openTasksLine({ openTasks: 3 })).toBe("3 open tasks");
  });
});

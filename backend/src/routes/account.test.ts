import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { TableItem } from "../db/client";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));

/** Downloading and deleting your own data (SECURITY.md, Your data). */
const app = createApp();

const ME = TEST_USER_ID;
const OTHER = "colleague";
const member = (pk: string, userId: string, role: string): TableItem => ({ pk, sk: `MEMBER#${userId}`, type: "MEMBER", role });

function seed(myRoleInWorkspace: string) {
  resetTable([
    { pk: `USER#${ME}`, sk: "AREA#work", type: "AREA", name: "Work" },
    { pk: `USER#${ME}`, sk: "TASK#t1", type: "TASK", title: "Mine", ttl: 1 },
    { pk: `USER#${ME}`, sk: "WORKSPACE_MEMBERSHIP#ws", type: "WORKSPACE_MEMBERSHIP" },
    { pk: "WORKSPACE#ws", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    member("WORKSPACE#ws", ME, myRoleInWorkspace),
    member("WORKSPACE#ws", OTHER, "owner"),
    { pk: `USER#${OTHER}`, sk: "AREA#theirs", type: "AREA", name: "Theirs" },
  ]);
}

describe("Account", () => {
  beforeEach(() => seed("member"));

  it("exports the person's own partition, without bookkeeping", async () => {
    const res = await request(app).get("/account/export").set({ [TEST_USER_HEADER]: ME });
    expect(res.status).toBe(200);
    expect(res.body.items.map((item: TableItem) => item.sk).sort()).toEqual(["AREA#work", "TASK#t1", "WORKSPACE_MEMBERSHIP#ws"]);
    expect(res.body.items.some((item: TableItem) => "pk" in item || "ttl" in item)).toBe(false);
  });

  it("deletes the person's data and takes them off shared spaces, leaving others' alone", async () => {
    expect((await request(app).delete("/account").set({ [TEST_USER_HEADER]: ME })).status).toBe(204);
    const left = allItems().map((item) => `${item.pk} ${item.sk}`);
    expect(left.filter((key) => key.includes(ME))).toEqual([]);
    expect(left).toContain(`USER#${OTHER} AREA#theirs`);
    expect(left).toContain(`WORKSPACE#ws MEMBER#${OTHER}`);
  });

  it("refuses, changing nothing, while they're a space's last owner", async () => {
    resetTable(allItems().map((item) => (item.sk === `MEMBER#${OTHER}` ? { ...item, role: "member" } : item.sk === `MEMBER#${ME}` ? { ...item, role: "owner" } : item)));
    const before = allItems().length;
    expect((await request(app).delete("/account").set({ [TEST_USER_HEADER]: ME })).status).toBe(409);
    expect(allItems().length).toBe(before);
  });
});

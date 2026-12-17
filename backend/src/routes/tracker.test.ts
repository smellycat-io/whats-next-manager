import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** A Workspace's project tracker (TRACKER.md). */
const app = createApp();
const path = "/workspaces/pmi/tracker";
const asReader = { [TEST_USER_HEADER]: "reader" };

beforeEach(() => {
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
  ]);
});

describe("project tracker", () => {
  it("imports rows in order, client's own before others', and lists them for viewers", async () => {
    const imported = await request(app)
      .put(path)
      .send({
        rows: [
          { tab: "assets", cells: { name: "Sole East art", value: "180000", ownership: "Promised" } },
          { tab: "programs", ledBy: "PIN", cells: { name: "Utah conference", progressNotes: "Artists not approached" } },
          { tab: "programs", cells: { name: "Grateful Dead big band", questions: "WHAT YEAR?" } },
        ],
      });
    expect(imported.status).toBe(200);
    const listed = await request(app).get(path).set(asReader);
    expect(listed.body.map((row: { cells: { name: string } }) => row.cells.name)).toEqual([
      "Grateful Dead big band",
      "Utah conference",
      "Sole East art",
    ]);
  });

  it("keeps old Operations & To-Dos rows only to move to tasks or delete", async () => {
    resetTable([...allItems(), { pk: allItems().find((item) => item.sk === "METADATA")!.pk, sk: "TRACKER_ROW#trust", type: "TRACKER_ROW", tab: "operations", cells: { name: "Charitable trust" }, position: 1 }]);
    expect((await request(app).get(path).set(asReader)).body.map((row: { tab: string }) => row.tab)).toContain("operations");
    expect((await request(app).put(`${path}/trust`).send({ cells: { name: "x" } })).status).toBe(400);
    await request(app).delete(`${path}/trust`).expect(204);
  });

  it("merges cell edits, clears blanks, and takes the client's answer", async () => {
    const added = await request(app).post(path).send({ tab: "programs", cells: { name: "KAWS at NYBG", questions: "HOW MANY EVENTS?" } });
    const updated = await request(app)
      .put(`${path}/${added.body.id}`)
      .send({ cells: { questions: "", deadlines: "May 22, 2027" }, clientAnswer: "Three events" });
    expect(updated.body).toMatchObject({ cells: { name: "KAWS at NYBG", deadlines: "May 22, 2027" }, clientAnswer: "Three events" });
    expect(updated.body.cells.questions).toBeUndefined();
  });

  it("refuses unknown columns, bad ownership, nameless rows and viewers' changes; a bad import changes nothing", async () => {
    await request(app).post(path).send({ tab: "programs", cells: { name: "Keep me" } });
    expect((await request(app).post(path).send({ tab: "programs", cells: { name: "x", value: "1" } })).status).toBe(400);
    expect((await request(app).post(path).send({ tab: "assets", cells: { name: "x", ownership: "Maybe" } })).status).toBe(400);
    // To-dos are tasks now: the old Operations & To-Dos tab takes no new rows.
    expect((await request(app).post(path).send({ tab: "operations", cells: { name: "x" } })).status).toBe(400);
    expect((await request(app).post(path).set(asReader).send({ tab: "programs", cells: { name: "x" } })).status).toBe(403);
    expect((await request(app).put(path).send({ rows: [{ tab: "assets", ledBy: "PIN", cells: { name: "x" } }] })).status).toBe(400);
    expect(allItems().filter((item) => item.type === "TRACKER_ROW").map((item) => (item.cells as { name: string }).name)).toEqual(["Keep me"]);
  });
});

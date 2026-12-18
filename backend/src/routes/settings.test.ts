import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

const app = createApp();
beforeEach(() => resetTable([]));

describe("previews", () => {
  it("start off, and turn on and off per account", async () => {
    expect((await request(app).get("/settings")).body.previews).toEqual([]);
    expect((await request(app).put("/settings").send({ previews: ["budget", "budget"] })).body.previews).toEqual(["budget"]);
    expect((await request(app).get("/settings")).body).toMatchObject({ previews: ["budget"], tokenBudgets: [] });
    expect((await request(app).put("/settings").send({ previews: [] })).body.previews).toEqual([]);
  });

  it("refuses features that aren't in preview", async () => {
    expect((await request(app).put("/settings").send({ previews: ["desks"] })).status).toBe(400);
    expect((await request(app).put("/settings").send({ previews: "budget" })).status).toBe(400);
  });
});

describe("the archive", () => {
  it("keeps finished tasks 6 months unless the person picks another period", async () => {
    expect((await request(app).get("/settings")).body.archiveKeeps).toBe("6m");
    expect((await request(app).put("/settings").send({ archiveKeeps: "forever" })).body.archiveKeeps).toBe("forever");
    expect((await request(app).get("/settings")).body.archiveKeeps).toBe("forever");
    expect((await request(app).put("/settings").send({ archiveKeeps: "2w" })).status).toBe(400);
  });
});

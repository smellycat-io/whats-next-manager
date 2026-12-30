import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Each person's own order for their lists (ARCHITECTURE.md, Reordering by hand). */
const app = createApp();
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });

beforeEach(() => resetTable([{ pk: `USER#${TEST_USER_ID}`, sk: "TASK#a", type: "TASK", name: "A" }]));

describe("task orders", () => {
  it("keeps a person's order per list, in its own item, apart from their tasks", async () => {
    expect((await request(app).get("/task-orders")).body).toEqual({});
    await request(app).put("/task-orders/project%2Fmaf").send({ taskIds: ["b", "a", "b"] }).expect(200);
    await request(app).put("/task-orders/all").send({ taskIds: ["a"] }).expect(200);
    expect((await request(app).get("/task-orders")).body).toEqual({ "project/maf": ["b", "a"], all: ["a"] });
    expect(allItems().find((item) => item.sk === "TASK_ORDER#project/maf")).toMatchObject({ pk: `USER#${TEST_USER_ID}`, type: "TASK_ORDER" });
    // Tasks aren't mixed up with orders.
    expect((await request(app).get("/tasks")).body.map((task: { id: string }) => task.id)).toEqual(["a"]);
  });

  it("is never seen or changed by a teammate", async () => {
    await request(app).put("/task-orders/project%2Fmaf").send({ taskIds: ["b", "a"] }).expect(200);
    expect((await request(app).get("/task-orders").set(as("sam"))).body).toEqual({});
    await request(app).put("/task-orders/project%2Fmaf").set(as("sam")).send({ taskIds: ["a", "b"] }).expect(200);
    expect((await request(app).get("/task-orders")).body).toEqual({ "project/maf": ["b", "a"] });
  });

  it("refuses an order that isn't a list of ids", async () => {
    expect((await request(app).put("/task-orders/all").send({ taskIds: "a" })).status).toBe(400);
    expect((await request(app).put("/task-orders/all").send({ taskIds: [1] })).status).toBe(400);
  });
});

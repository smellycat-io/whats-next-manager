import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { TableItem } from "../db/client";
import { TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Deleting a personal project. */
const app = createApp();

const userKey = `USER#${TEST_USER_ID}`;
const find = (sk: string) => allItems().find((item) => item.pk === userKey && item.sk === sk);
const task = (id: string, fields: Record<string, unknown> = {}): TableItem => ({ pk: userKey, sk: `TASK#${id}`, type: "TASK", name: id, ...fields });

describe("deleting a personal project", () => {
  beforeEach(() =>
    resetTable([
      { pk: userKey, sk: "PROJECT#garden", type: "PROJECT", name: "Garden", areaIds: [] },
      task("dig", { projectId: "garden" }),
      task("water", { blockedByTaskIds: ["dig"] }),
      { pk: userKey, sk: "TASK_UPDATE#dig#2026-12-01T00:00:00Z#a", type: "TASK_UPDATE", taskId: "dig", text: "started" },
    ]),
  );

  it("removes it with its tasks and their logs, and frees tasks that waited on them", async () => {
    expect((await request(app).delete("/projects/garden")).status).toBe(204);
    expect(find("PROJECT#garden")).toBeUndefined();
    expect(find("TASK#dig")).toBeUndefined();
    expect(find("TASK_UPDATE#dig#2026-12-01T00:00:00Z#a")).toBeUndefined();
    expect(find("TASK#water")?.blockedByTaskIds).toEqual([]);
  });

  it("refuses while it has contracts or logged time", async () => {
    for (const billing of [
      { pk: userKey, sk: "CONTRACT#c1", type: "CONTRACT", projectIds: ["garden"] },
      { pk: userKey, sk: "TIME_ENTRY#t1", type: "TIME_ENTRY", projectId: "garden" },
    ]) {
      resetTable([{ pk: userKey, sk: "PROJECT#garden", type: "PROJECT", name: "Garden" }, billing]);
      const response = await request(app).delete("/projects/garden");
      expect(response.status).toBe(409);
      expect(response.body.message).toBe("This project has contracts or logged time, so it can't be deleted");
      expect(find("PROJECT#garden")).toBeDefined();
    }
  });

  it("waits while an agent is working on one of its tasks", async () => {
    resetTable([{ pk: userKey, sk: "PROJECT#garden", type: "PROJECT", name: "Garden" }, task("dig", { projectId: "garden", agentState: "running" })]);
    expect((await request(app).delete("/projects/garden")).status).toBe(409);
    expect(find("TASK#dig")).toBeDefined();
  });

  it("answers 404 for a project that isn't there", async () => {
    expect((await request(app).delete("/projects/nope")).status).toBe(404);
  });
});

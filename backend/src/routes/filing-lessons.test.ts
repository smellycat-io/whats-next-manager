import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_ACTOR_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** "Did I file this right?" and what the dispatcher learns from it (AGENT-WORKERS.md, Filing checks). */
const app = createApp();
const pk = `USER#${TEST_USER_ID}`;
const asAgent = { [TEST_ACTOR_HEADER]: "agent" };
const lessons = () => allItems().filter((item) => item.type === "FILING_LESSON");

beforeEach(() => {
  resetTable([
    { pk, sk: "PROJECT#pen", type: "PROJECT", name: "PEN", areaIds: [] },
    { pk, sk: "PROJECT#maf", type: "PROJECT", name: "MAF", areaIds: [] },
    { pk, sk: "TASK#gala", type: "TASK", name: "Call the venue", description: "about the gala", status: "Unsorted", areaIds: [] },
  ]);
});

async function fileAsDispatcher() {
  const filed = await request(app).put("/tasks/gala").set(asAgent).send({ projectId: "maf", status: "To Do", filingReason: "names MAF" });
  expect(filed.body).toMatchObject({ projectId: "maf", filingReason: "names MAF" });
  expect(lessons()).toEqual([]);
}

describe("filing checks", () => {
  it("learn 'right' when the user confirms the dispatcher's guess", async () => {
    await fileAsDispatcher();
    const confirmed = await request(app).put("/tasks/gala").send({ filingReason: null });
    expect(confirmed.body.filingReason).toBeNull();
    expect(lessons()).toEqual([expect.objectContaining({ text: "Call the venue about the gala", projectId: "maf", verdict: "right" })]);
  });

  it("learn 'moved' when the user changes where it went, and close the check", async () => {
    await fileAsDispatcher();
    const moved = await request(app).put("/tasks/gala").send({ projectId: "pen" });
    expect(moved.body).toMatchObject({ projectId: "pen", filingReason: null });

    const listed = await request(app).get("/tasks/filing-lessons").set(asAgent);
    expect(listed.body).toEqual([expect.objectContaining({ taskId: "gala", projectId: "pen", verdict: "moved" })]);
  });

  it("learn from any move of the user's own task, but not from renames or the dispatcher's own changes", async () => {
    await request(app).put("/tasks/gala").send({ name: "Call the gala venue" });
    await request(app).put("/tasks/gala").set(asAgent).send({ projectId: "pen" });
    expect(lessons()).toEqual([]);
    await request(app).put("/tasks/gala").send({ projectId: "maf" });
    expect(lessons()).toEqual([expect.objectContaining({ projectId: "maf", verdict: "moved" })]);
  });

  it("let only the dispatcher set a filing reason", async () => {
    const response = await request(app).put("/tasks/gala").send({ filingReason: "I say so" });
    expect(response.status).toBe(400);
  });
});

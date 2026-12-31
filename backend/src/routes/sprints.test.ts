import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** A Workspace's sprint goals — see SPRINTS.md. */
const app = createApp();
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });

beforeEach(() => {
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "PMI", sprintAnchor: "2026-12-28" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#boss", type: "MEMBER", role: "manager" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#sam", type: "MEMBER", role: "staff" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
    { pk: `USER#${TEST_USER_ID}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" },
  ]);
});

describe("sprint goals", () => {
  it("are set by Owners and Managers, one item per sprint, and seen by everyone", async () => {
    const saved = await request(app).put("/workspaces/pmi/sprints/2027-01-11").send({ goal: "  Board pack\nout " });
    expect(saved.body).toEqual({ startDate: "2027-01-11", goal: "Board pack out" });
    await request(app).put("/workspaces/pmi/sprints/2026-12-28").set(as("boss")).send({ goal: "Kickoff" }).expect(200);
    expect(allItems().filter((item) => item.type === "SPRINT").map((item) => item.sk).sort()).toEqual(["SPRINT#2026-12-28", "SPRINT#2027-01-11"]);

    const listed = await request(app).get("/workspaces/pmi/sprints?from=2026-12-28&to=2027-03-28").set(as("reader"));
    expect(listed.body).toEqual([
      { startDate: "2026-12-28", goal: "Kickoff" },
      { startDate: "2027-01-11", goal: "Board pack out" },
    ]);
    expect((await request(app).get("/workspaces/pmi/sprints?from=2027-01-01&to=2027-03-28").set(as("reader"))).body).toHaveLength(1);
  });

  it("can't be set by Staff or viewers", async () => {
    await request(app).put("/workspaces/pmi/sprints/2027-01-11").set(as("sam")).send({ goal: "Mine" }).expect(403);
    await request(app).put("/workspaces/pmi/sprints/2027-01-11").set(as("reader")).send({ goal: "Mine" }).expect(403);
    await request(app).get("/workspaces/pmi/sprints").set(as("stranger")).expect(404);
  });

  it("go only on a sprint's first day, and clear when blank", async () => {
    await request(app).put("/workspaces/pmi/sprints/2027-01-12").send({ goal: "Off by one" }).expect(400);
    await request(app).put("/workspaces/pmi/sprints/2027-03-22").send({ goal: "Planning week" }).expect(400);
    await request(app).put("/workspaces/pmi/sprints/2027-01-11").send({ goal: "x".repeat(201) }).expect(400);
    await request(app).put("/workspaces/pmi/sprints/2027-01-11").send({ goal: "Board pack" }).expect(200);
    await request(app).put("/workspaces/pmi/sprints/2027-01-11").send({ goal: "  " }).expect(204);
    expect(allItems().some((item) => item.type === "SPRINT")).toBe(false);
  });

  it("follow the shared calendar for a Workspace without its own anchor, and the Workspace says which it uses", async () => {
    resetTable([
      { pk: "WORKSPACE#new", sk: "METADATA", type: "WORKSPACE", name: "New" },
      { pk: "WORKSPACE#new", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
      { pk: `USER#${TEST_USER_ID}`, sk: "WORKSPACE_MEMBERSHIP#new", type: "WORKSPACE_MEMBERSHIP" },
    ]);
    await request(app).put("/workspaces/new/sprints/2027-01-11").send({ goal: "Default calendar" }).expect(200);
    expect((await request(app).get("/workspaces")).body).toEqual([expect.objectContaining({ id: "new", sprintAnchor: null })]);
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { putItem, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** A Workspace's sprint goals — see SPRINTS.md. */
const app = createApp();
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const putGoal = (startDate: string, goal: string) => void putItem({ pk: "WORKSPACE#pmi", sk: `SPRINT#${startDate}`, type: "SPRINT", goal });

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

describe("a Workspace's sprint goals", () => {
  it("saved before Project goals stay readable by everyone, and can't be set any more", async () => {
    putGoal("2026-12-28", "Kickoff");
    putGoal("2027-01-11", "Board pack out");
    const listed = await request(app).get("/workspaces/pmi/sprints?from=2026-12-28&to=2027-03-28").set(as("reader"));
    expect(listed.body).toEqual([
      { startDate: "2026-12-28", goal: "Kickoff" },
      { startDate: "2027-01-11", goal: "Board pack out" },
    ]);
    expect((await request(app).get("/workspaces/pmi/sprints?from=2027-01-01&to=2027-03-28").set(as("reader"))).body).toHaveLength(1);
    await request(app).put("/workspaces/pmi/sprints/2027-01-11").send({ goal: "New" }).expect(404);
  });

  it("aren't seen by people outside the Workspace", async () => {
    await request(app).get("/workspaces/pmi/sprints").set(as("stranger")).expect(404);
  });

  it("follow the shared calendar for a Workspace without its own anchor, and the Workspace says which it uses", async () => {
    resetTable([
      { pk: "WORKSPACE#new", sk: "METADATA", type: "WORKSPACE", name: "New" },
      { pk: "WORKSPACE#new", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
      { pk: `USER#${TEST_USER_ID}`, sk: "WORKSPACE_MEMBERSHIP#new", type: "WORKSPACE_MEMBERSHIP" },
    ]);
    expect((await request(app).get("/workspaces")).body).toEqual([expect.objectContaining({ id: "new", sprintAnchor: null })]);
  });
});

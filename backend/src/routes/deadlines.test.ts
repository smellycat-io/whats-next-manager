import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Deadlines and their links to tasks (DEADLINES.md), with made-up sample data. */
const app = createApp();
const ME = TEST_USER_ID;
const asReader = { [TEST_USER_HEADER]: "reader" };

beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "Sample project" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "Sample project", workspaceId: "pmi" },
    { pk: "PROJECT#maf", sk: "TASK#deck", type: "TASK", name: "Draft the deck", projectId: "maf", deadline: "2027-01-20" },
    { pk: "PROJECT#maf", sk: "TASK#venue", type: "TASK", name: "Book a venue", projectId: "maf" },
    { pk: `USER#${ME}`, sk: "AREA#health", type: "AREA", name: "Health" },
    { pk: `USER#${ME}`, sk: "TASK#form", type: "TASK", name: "Send the form", areaIds: ["health"] },
    { pk: `USER#${ME}`, sk: "TASK#other", type: "TASK", name: "Elsewhere", areaIds: [] },
  ]),
);

async function add(path: string, fields: object) {
  return (await request(app).post(`${path}/deadlines`).send(fields).expect(201)).body;
}

describe("a space's deadlines", () => {
  it("adds, lists soonest first, changes and deletes them", async () => {
    const pitch = await add("/projects/maf", { name: "  Sample pitch ", date: "2027-01-22", description: "Deck sent" });
    expect(pitch).toMatchObject({ name: "Sample pitch", date: "2027-01-22", description: "Deck sent", space: { kind: "project", id: "maf" }, links: [] });
    await add("/projects/maf", { name: "Sample board meeting", date: "2027-01-10" });

    const { body: list } = await request(app).get("/projects/maf/deadlines").expect(200);
    expect(list.map((deadline: { name: string }) => deadline.name)).toEqual(["Sample board meeting", "Sample pitch"]);

    const { body: moved } = await request(app).put(`/projects/maf/deadlines/${pitch.id}`).send({ date: "2027-01-05", description: "" }).expect(200);
    expect(moved).toMatchObject({ date: "2027-01-05", description: null, name: "Sample pitch" });

    await request(app).delete(`/projects/maf/deadlines/${pitch.id}`).expect(204);
    expect((await request(app).get("/projects/maf/deadlines")).body).toHaveLength(1);
  });

  it("keeps an Area's deadlines apart from its owner's other spaces", async () => {
    await add("/areas/health", { name: "Sample renewal", date: "2027-02-01" });
    expect((await request(app).get("/areas/health/deadlines")).body).toHaveLength(1);
    expect(allItems().find((item) => item.type === "DEADLINE")?.sk).toMatch(/^DEADLINE#area:health#/);
  });

  it("keeps the tracker row a deadline was made from, set only when it's made", async () => {
    const grant = await add("/projects/maf", { name: "Sample grant", date: "2027-03-15", trackerRowId: "row-1" });
    expect(grant.trackerRowId).toBe("row-1");
    const { body: renamed } = await request(app).put(`/projects/maf/deadlines/${grant.id}`).send({ name: "Sample grant due", trackerRowId: "row-2" }).expect(200);
    expect(renamed).toMatchObject({ name: "Sample grant due", trackerRowId: "row-1" });
    expect((await add("/projects/maf", { name: "Sample typed", date: "2027-03-16" })).trackerRowId).toBeNull();
    await request(app).post("/projects/maf/deadlines").send({ name: "Sample", date: "2027-03-15", trackerRowId: 7 }).expect(400);
  });

  it("refuses a missing name or a date that isn't YYYY-MM-DD", async () => {
    await request(app).post("/projects/maf/deadlines").send({ name: " ", date: "2027-01-22" }).expect(400);
    await request(app).post("/projects/maf/deadlines").send({ name: "Sample", date: "Jan 22" }).expect(400);
    await request(app).post("/projects/maf/deadlines").send({ name: "Sample" }).expect(400);
  });

  it("lets viewers read them but not change them", async () => {
    const deadline = await add("/workspaces/pmi", { name: "Sample trust", date: "2027-03-01" });
    expect((await request(app).get("/workspaces/pmi/deadlines").set(asReader).expect(200)).body).toHaveLength(1);
    await request(app).post("/workspaces/pmi/deadlines").set(asReader).send({ name: "No", date: "2027-03-01" }).expect(403);
    await request(app).put(`/workspaces/pmi/deadlines/${deadline.id}/links/deck`).set(asReader).expect(403);
  });
});

describe("linking tasks", () => {
  it("links a space's tasks without changing their due dates, and a Workspace reaches its Projects' tasks", async () => {
    const deadline = await add("/workspaces/pmi", { name: "Sample trust", date: "2027-03-01" });
    const { body: link } = await request(app).put(`/workspaces/pmi/deadlines/${deadline.id}/links/deck`).expect(200);
    expect(link).toMatchObject({ taskId: "deck", source: "manual", linkedBy: ME });
    await request(app).put(`/workspaces/pmi/deadlines/${deadline.id}/links/venue`).expect(200);

    const [listed] = (await request(app).get("/workspaces/pmi/deadlines")).body;
    expect(listed.links.map((each: { taskId: string }) => each.taskId)).toEqual(["deck", "venue"]);
    expect(allItems().find((item) => item.sk === "TASK#deck")?.deadline).toBe("2027-01-20");
  });

  it("only links tasks in the space", async () => {
    const deadline = await add("/areas/health", { name: "Sample renewal", date: "2027-02-01" });
    await request(app).put(`/areas/health/deadlines/${deadline.id}/links/form`).expect(200);
    await request(app).put(`/areas/health/deadlines/${deadline.id}/links/other`).expect(404);
    await request(app).put(`/areas/health/deadlines/${deadline.id}/links/deck`).expect(404);
  });

  it("remembers an unlink, and Undo links it again", async () => {
    const deadline = await add("/projects/maf", { name: "Sample pitch", date: "2027-01-22" });
    await request(app).put(`/projects/maf/deadlines/${deadline.id}/links/deck`).expect(200);
    await request(app).delete(`/projects/maf/deadlines/${deadline.id}/links/deck`).expect(204);

    expect((await request(app).get("/projects/maf/deadlines")).body[0].links).toEqual([]);
    expect(allItems().find((item) => item.type === "DEADLINE_LINK")).toMatchObject({ unlinked: true, unlinkedBy: ME });
    await request(app).delete(`/projects/maf/deadlines/${deadline.id}/links/deck`).expect(404);

    await request(app).put(`/projects/maf/deadlines/${deadline.id}/links/deck`).expect(200);
    expect((await request(app).get("/projects/maf/deadlines")).body[0].links).toHaveLength(1);
  });

  it("drops a deadline's links with it, and hides links to tasks no longer in the space", async () => {
    const deadline = await add("/projects/maf", { name: "Sample pitch", date: "2027-01-22" });
    await request(app).put(`/projects/maf/deadlines/${deadline.id}/links/deck`).expect(200);
    await request(app).put(`/projects/maf/deadlines/${deadline.id}/links/venue`).expect(200);
    await request(app).delete("/projects/maf/tasks/venue").expect(204);
    expect((await request(app).get("/projects/maf/deadlines")).body[0].links.map((each: { taskId: string }) => each.taskId)).toEqual(["deck"]);

    await request(app).delete(`/projects/maf/deadlines/${deadline.id}`).expect(204);
    expect(allItems().filter((item) => item.type === "DEADLINE_LINK")).toEqual([]);
  });
});

describe("Home's calendar", () => {
  beforeEach(() =>
    resetTable([
      ...allItems(),
      { pk: `USER#${ME}`, sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" },
      { pk: "USER#reader", sk: "WORKSPACE_MEMBERSHIP#pmi", type: "WORKSPACE_MEMBERSHIP" },
      { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer", projectIds: ["maf"] },
      { pk: "WORKSPACE#pmi", sk: "PROJECT#pen", type: "WORKSPACE_PROJECT", name: "Hidden project" },
      { pk: "PROJECT#pen", sk: "METADATA", type: "PROJECT", name: "Hidden project", workspaceId: "pmi" },
      { pk: `USER#${ME}`, sk: "PROJECT#garden", type: "PROJECT", name: "Garden", areaIds: [] },
    ]),
  );

  it("shows every deadline the person can see, soonest first, each with its space's name", async () => {
    await add("/workspaces/pmi", { name: "Sample trust", date: "2027-03-01" });
    await add("/projects/maf", { name: "Sample board meeting", date: "2027-01-10" });
    await add("/projects/pen", { name: "Sample pitch", date: "2027-01-12" });
    await add("/areas/health", { name: "Sample renewal", date: "2027-02-01" });
    await add("/projects/garden", { name: "Sample planting", date: "2027-04-01" });

    const { body: mine } = await request(app).get("/homes/me/deadlines").expect(200);
    expect(mine.map(({ name, spaceName }: { name: string; spaceName: string }) => `${name} · ${spaceName}`)).toEqual([
      "Sample board meeting · Sample project",
      "Sample pitch · Hidden project",
      "Sample renewal · Health",
      "Sample trust · Sample org",
      "Sample planting · Garden",
    ]);
    expect(mine[0]).toEqual({ id: expect.any(String), name: "Sample board meeting", date: "2027-01-10", space: { kind: "project", id: "maf" }, spaceName: "Sample project" });

    // Someone limited to one Project doesn't see the others' deadlines.
    const { body: theirs } = await request(app).get("/homes/me/deadlines").set(asReader).expect(200);
    expect(theirs.map(({ name }: { name: string }) => name)).toEqual(["Sample board meeting", "Sample trust"]);
  });
});

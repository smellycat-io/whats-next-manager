import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Desks and the tasks on them (DESKS.md), with the wireframes' made-up sample desks. */
const app = createApp();
const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });

beforeEach(() =>
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#sam", type: "MEMBER", role: "staff" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "Sample project" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "Sample project", workspaceId: "pmi" },
    { pk: "PROJECT#maf", sk: "TASK#trustees", type: "TASK", name: "Ask two people to be trustees", projectId: "maf" },
    { pk: "PROJECT#maf", sk: "TASK#books", type: "TASK", name: "Close the books", projectId: "maf" },
    { pk: "PROJECT#other", sk: "METADATA", type: "PROJECT", name: "Unrelated project" },
    { pk: "PROJECT#other", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: "PROJECT#other", sk: "TASK#elsewhere", type: "TASK", name: "Elsewhere", projectId: "other" },
    { pk: me, sk: "PROJECT#site", type: "PROJECT", name: "Sample site", areaIds: [] },
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health" },
  ]),
);

async function add(path: string, fields: object) {
  return (await request(app).post(`${path}/desks`).send(fields).expect(201)).body;
}
const desksOf = async (path: string, headers = {}) => (await request(app).get(`${path}/desks`).set(headers).expect(200)).body;
const folders = () => allItems().filter((item) => item.kind === "folder");

describe("a space's desks", () => {
  it("adds them, each with its own folder under Documents › Desks, and lists them by name", async () => {
    const trust = await add("/projects/maf", { name: " Trust formation ", covers: "Setting up the trust: trustees, registration, the deed." });
    await add("/projects/maf", { name: "Administration" });
    expect(trust).toMatchObject({ name: "Trust formation", covers: "Setting up the trust: trustees, registration, the deed.", space: { kind: "project", id: "maf" }, openTasks: 0 });

    const top = folders().filter((item) => item.name === "Desks");
    expect(top).toHaveLength(1);
    const trustFolder = folders().find((item) => item.name === "Trust formation")!;
    expect(trustFolder).toMatchObject({ pk: "PROJECT#maf", parentId: top[0].sk.slice("DRIVE#".length) });
    expect(trust.folderId).toBe(trustFolder.sk.slice("DRIVE#".length));
    expect((await desksOf("/projects/maf")).map((desk: { name: string }) => desk.name)).toEqual(["Administration", "Trust formation"]);
  });

  it("renames a desk's folder with it, and refuses a second desk of the same name", async () => {
    const desk = await add("/workspaces/pmi", { name: "Accounting" });
    await request(app).post("/workspaces/pmi/desks").send({ name: "accounting" }).expect(409);
    const renamed = (await request(app).put(`/workspaces/pmi/desks/${desk.id}`).send({ name: "Bookkeeping", covers: "The books." }).expect(200)).body;
    expect(renamed).toMatchObject({ name: "Bookkeeping", covers: "The books." });
    expect(folders().map((item) => item.name).sort()).toEqual(["Bookkeeping", "Desks"]);
  });

  it("are on Workspaces and projects, personal ones included, never on Areas", async () => {
    await add("/projects/site", { name: "Marketing" });
    expect(allItems().find((item) => item.type === "DESK")?.sk).toMatch(/^DESK#project:site#/);
    expect((await request(app).post("/areas/health/desks").send({ name: "Fitness" })).status).toBe(404);
  });

  it("are seen with the manager, and made and changed only by owners and managers (PERMISSIONS.md)", async () => {
    const desk = await add("/workspaces/pmi", { name: "Accounting" });
    expect(await desksOf("/workspaces/pmi", as("sam"))).toHaveLength(1);
    expect((await request(app).get("/workspaces/pmi/desks").set(as("reader"))).status).toBeGreaterThanOrEqual(403);
    expect((await request(app).post("/workspaces/pmi/desks").set(as("sam")).send({ name: "Organization" })).status).toBe(403);
    expect((await request(app).put(`/workspaces/pmi/desks/${desk.id}`).set(as("sam")).send({ name: "Mine" })).status).toBe(403);
    expect((await request(app).delete(`/workspaces/pmi/desks/${desk.id}`).set(as("sam"))).status).toBe(403);
  });

  it("refuses a missing name", async () => {
    await request(app).post("/projects/maf/desks").send({ name: "  " }).expect(400);
  });
});

describe("tasks on a desk", () => {
  const putTask = (taskId: string, fields: object, project = "maf") => request(app).put(`/projects/${project}/tasks/${taskId}`).send(fields);

  it("take a desk of their Project or of its Workspace, and count as its open tasks", async () => {
    const trust = await add("/projects/maf", { name: "Trust formation" });
    const accounting = await add("/workspaces/pmi", { name: "Accounting" });
    expect((await putTask("trustees", { deskId: trust.id }).expect(200)).body.deskId).toBe(trust.id);
    await putTask("books", { deskId: accounting.id }).expect(200);
    expect((await desksOf("/projects/maf"))[0].openTasks).toBe(1);
    expect((await desksOf("/workspaces/pmi"))[0].openTasks).toBe(1);

    await putTask("books", { completed: true }).expect(200);
    expect((await desksOf("/workspaces/pmi"))[0].openTasks).toBe(0);
    expect((await putTask("trustees", { deskId: null }).expect(200)).body.deskId).toBeNull();
  });

  it("can't take another space's desk", async () => {
    const trust = await add("/projects/maf", { name: "Trust formation" });
    await putTask("elsewhere", { deskId: trust.id }, "other").expect(400);
    await request(app).post("/projects/other/tasks").send({ name: "Sneak in", deskId: trust.id }).expect(400);
  });

  it("are made on a desk, in a personal project too, and leave it when the task moves to another project", async () => {
    const desk = await add("/projects/site", { name: "Marketing" });
    const task = (await request(app).post("/tasks").send({ name: "Write the launch post", projectId: "site", deskId: desk.id }).expect(201)).body;
    expect(task.deskId).toBe(desk.id);
    await request(app).post("/tasks").send({ name: "No project", deskId: desk.id }).expect(400);
    const moved = (await request(app).put(`/tasks/${task.id}`).send({ projectId: null, areaIds: ["health"] }).expect(200)).body;
    expect(moved.deskId).toBeNull();
  });

  it("keep their desk from being deleted until they're off it; its reports stay in Documents", async () => {
    const trust = await add("/projects/maf", { name: "Trust formation" });
    await putTask("trustees", { deskId: trust.id }).expect(200);
    expect((await request(app).delete(`/projects/maf/desks/${trust.id}`)).status).toBe(409);
    await putTask("trustees", { deskId: null }).expect(200);
    await request(app).delete(`/projects/maf/desks/${trust.id}`).expect(204);
    expect(await desksOf("/projects/maf")).toEqual([]);
    expect(folders().some((item) => item.name === "Trust formation")).toBe(true);
  });
});

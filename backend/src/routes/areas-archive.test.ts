import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Archiving an Area hides it and its tasks until it's restored (DATA-MODEL.md). */
const app = createApp();
const me = `USER#${TEST_USER_ID}`;
const homeDrive = `DRIVE#home:${TEST_USER_ID}#`;

beforeEach(() =>
  resetTable([
    { pk: me, sk: "AREA#garden", type: "AREA", name: "Garden", kind: "life", defaultPriorityLevelId: "love" },
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health", kind: "life", defaultPriorityLevelId: "safety" },
    { pk: me, sk: "TASK#weed", type: "TASK", name: "Weed", areaIds: ["garden"], completed: false },
    { pk: me, sk: "TASK#both", type: "TASK", name: "Walk outside", areaIds: ["garden", "health"], completed: false },
    { pk: me, sk: "DRIVE#area:garden#plans", type: "DRIVE_ITEM", kind: "folder", name: "Plans" },
    { pk: me, sk: "DRIVE#area:garden#beds", type: "DRIVE_ITEM", kind: "note", name: "Beds", parentId: "plans", body: "tomatoes" },
  ]),
);

const areaNames = async (query = "") => (await request(app).get(`/areas${query}`)).body.map((area: { name: string }) => area.name);
const taskNames = async () => (await request(app).get("/tasks")).body.map((task: { name: string }) => task.name);

describe("archiving an Area", () => {
  it("hides it and the tasks filed only under it, keeping its Documents, until it's restored", async () => {
    const archived = await request(app).post("/areas/garden/archive").send({}).expect(200);
    expect(archived.body).toMatchObject({ name: "Garden", archived: true });
    expect(await areaNames()).toEqual(["Health"]);
    expect(await areaNames("?archived=true")).toEqual(["Garden", "Health"]);
    expect(await taskNames()).toEqual(["Walk outside"]);
    expect(allItems().some((item) => item.sk === "DRIVE#area:garden#beds")).toBe(true);

    expect((await request(app).post("/areas/garden/restore").expect(200)).body.archived).toBe(false);
    expect(await areaNames()).toEqual(["Garden", "Health"]);
    expect((await taskNames()).sort()).toEqual(["Walk outside", "Weed"]);
  });

  it("can move its Documents into a folder named after it in Home's Documents", async () => {
    await request(app).post("/areas/garden/archive").send({ documents: "home" }).expect(200);
    const home = allItems().filter((item) => (item.sk as string).startsWith(homeDrive));
    const folder = home.find((item) => item.name === "Garden");
    expect(folder).toMatchObject({ kind: "folder" });
    expect(home.find((item) => item.name === "Plans")).toMatchObject({ parentId: (folder!.sk as string).slice(homeDrive.length) });
    expect(home.find((item) => item.name === "Beds")).toMatchObject({ parentId: "plans", body: "tomatoes" });
    expect(allItems().some((item) => (item.sk as string).startsWith("DRIVE#area:garden#"))).toBe(false);
  });

  it("refuses an unknown choice or Area", async () => {
    expect((await request(app).post("/areas/garden/archive").send({ documents: "trash" })).status).toBe(400);
    expect((await request(app).post("/areas/nope/archive").send({})).status).toBe(404);
    expect((await request(app).post("/areas/nope/restore")).status).toBe(404);
  });
});

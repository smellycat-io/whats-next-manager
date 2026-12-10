import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { putFile, resetFiles, storedKeys } from "../test-support/fake-files";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "me@example.com", displayName: null }),
}));

/** Every space's Drive of context documents — see AI-MANAGER.md. */
const app = createApp();

const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const driveSks = (pk: string) => allItems().filter((item) => item.pk === pk && item.sk.startsWith("DRIVE#")).map((item) => item.sk);

beforeEach(() => {
  resetFiles();
  resetTable([
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health" },
    { pk: me, sk: "AREA#home", type: "AREA", name: "Home" },
    { pk: me, sk: "PROJECT#garden", type: "PROJECT", name: "Garden", areaIds: [] },
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
  ]);
});

async function add(path: string, fields: Record<string, unknown>) {
  const response = await request(app).post(`${path}/drive`).send(fields);
  expect(response.status).toBe(201);
  return response.body as { id: string };
}

describe("a Drive", () => {
  it("holds folders and notes, listed without note bodies and read one at a time", async () => {
    const folder = await add("/areas/health", { kind: "folder", name: " Appointments " });
    const note = await add("/areas/health", { kind: "note", name: "Dr. Lee, Dec 3", parentId: folder.id, body: "# Notes\nBlood test due" });

    const listed = await request(app).get("/areas/health/drive");
    expect(listed.body).toHaveLength(2);
    expect(listed.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: folder.id, kind: "folder", name: "Appointments", parentId: null }),
        expect.objectContaining({ id: note.id, kind: "note", parentId: folder.id, createdBy: ME }),
      ]),
    );
    expect(listed.body.some((item: { body?: string }) => "body" in item)).toBe(false);
    expect((await request(app).get(`/areas/health/drive/${note.id}`)).body.body).toBe("# Notes\nBlood test due");
  });

  it("keeps each of a user's spaces' Drives apart", async () => {
    await add("/areas/health", { kind: "note", name: "Private" });
    expect((await request(app).get("/areas/home/drive")).body).toEqual([]);
    expect((await request(app).get("/projects/garden/drive")).body).toEqual([]);
    expect((await request(app).get("/areas/nope/drive")).status).toBe(404);
  });

  it("renames, moves and edits, refusing a folder inside itself", async () => {
    const outer = await add("/areas/health", { kind: "folder", name: "Outer" });
    const inner = await add("/areas/health", { kind: "folder", name: "Inner", parentId: outer.id });
    const note = await add("/areas/health", { kind: "note", name: "n" });

    const edited = await request(app).put(`/areas/health/drive/${note.id}`).send({ name: "Renamed", parentId: inner.id, body: "new" });
    expect(edited.body).toMatchObject({ name: "Renamed", parentId: inner.id, body: "new" });
    const back = await request(app).put(`/areas/health/drive/${note.id}`).send({ parentId: null });
    expect(back.body.parentId).toBeNull();

    const loop = await request(app).put(`/areas/health/drive/${outer.id}`).send({ parentId: inner.id });
    expect(loop.status).toBe(400);
    expect(loop.body.message).toBe("A folder can't go inside itself");
    expect((await request(app).put(`/areas/health/drive/${outer.id}`).send({ body: "x" })).status).toBe(400);
    expect((await request(app).post("/areas/health/drive").send({ kind: "note", name: "x", parentId: note.id })).status).toBe(400);
  });

  it("deletes a folder with everything inside it", async () => {
    const outer = await add("/areas/health", { kind: "folder", name: "Outer" });
    const inner = await add("/areas/health", { kind: "folder", name: "Inner", parentId: outer.id });
    await add("/areas/health", { kind: "note", name: "deep", parentId: inner.id });
    const kept = await add("/areas/health", { kind: "note", name: "kept" });

    expect((await request(app).delete(`/areas/health/drive/${outer.id}`)).status).toBe(204);
    expect(driveSks(me)).toEqual([`DRIVE#area:health#${kept.id}`]);
  });

  it("refuses notes over the size cap", async () => {
    const response = await request(app).post("/areas/health/drive").send({ kind: "note", name: "big", body: "x".repeat(300_001) });
    expect(response.status).toBe(400);
  });

  it("goes with its Area or project when deleted", async () => {
    await add("/areas/health", { kind: "note", name: "n" });
    await add("/projects/garden", { kind: "note", name: "n" });
    await request(app).delete("/areas/health");
    await request(app).delete("/projects/garden");
    expect(driveSks(me)).toEqual([]);
  });
});

describe("a shared space's Drive", () => {
  it("is read by viewers and changed by members, and out of reach for others and agents", async () => {
    const note = await add("/workspaces/pin", { kind: "note", name: "Standup", body: "agenda" });
    expect((await request(app).get(`/workspaces/pin/drive/${note.id}`).set(as("reader"))).body.body).toBe("agenda");
    expect((await request(app).post("/workspaces/pin/drive").set(as("reader")).send({ kind: "note", name: "x" })).status).toBe(403);
    expect((await request(app).get("/workspaces/pin/drive").set(as("outsider"))).status).toBe(404);
    expect((await request(app).get("/workspaces/pin/drive").set(TEST_ACTOR_HEADER, "agent")).status).toBe(404);
  });

  it("moves with a project as it's shared and made personal again, keeping its ids", async () => {
    const note = await add("/projects/garden", { kind: "note", name: "Plan" });
    expect((await request(app).post("/projects/garden/share")).status).toBe(200);
    expect(driveSks(me)).toEqual([]);
    expect(driveSks("PROJECT#garden")).toEqual([`DRIVE#${note.id}`]);
    expect((await request(app).get(`/projects/garden/drive/${note.id}`)).body.name).toBe("Plan");

    expect((await request(app).post("/projects/garden/unshare")).status).toBe(200);
    expect(driveSks(me)).toEqual([`DRIVE#project:garden#${note.id}`]);
  });
});

/** Uploads a file the way the browser does: start, PUT to S3, finish. */
async function upload(path: string, fields: Record<string, unknown> = {}) {
  const sent = { name: "scan.pdf", mimeType: "application/pdf", size: 1200, ...fields };
  const started = await request(app).post(`${path}/drive/uploads`).send(sent);
  expect(started.status).toBe(201);
  expect(started.body.item).toMatchObject({ kind: "file", uploadState: "uploading", mimeType: sent.mimeType, size: 1200 });
  expect(started.body.uploadUrl).toBe(`https://files.test/drive/${started.body.item.id}?put&type=${encodeURIComponent(sent.mimeType)}`);
  putFile(`drive/${started.body.item.id}`, 1200);
  const finished = await request(app).post(`${path}/drive/${started.body.item.id}/uploaded`);
  expect(finished.body).toMatchObject({ uploadState: "ready" });
  return started.body.item as { id: string };
}

describe("files in a Drive", () => {
  it("are uploaded straight to storage, then opened through a short-lived link", async () => {
    const file = await upload("/areas/health");
    const opened = await request(app).get(`/areas/health/drive/${file.id}/download`);
    expect(opened.body.url).toBe(`https://files.test/drive/${file.id}?get&name=scan.pdf&inline`);

    const saved = await upload("/areas/health", { name: "page.html", mimeType: "text/html" });
    expect((await request(app).get(`/areas/health/drive/${saved.id}/download`)).body.url).toMatch(/&attachment$/);
  });

  it("aren't ready, or opened, until the upload arrives", async () => {
    const started = await request(app).post("/areas/health/drive/uploads").send({ name: "x.png", mimeType: "image/png", size: 10 });
    const early = await request(app).post(`/areas/health/drive/${started.body.item.id}/uploaded`);
    expect(early.status).toBe(409);
    expect((await request(app).get(`/areas/health/drive/${started.body.item.id}/download`)).status).toBe(404);
  });

  it("refuse files over the cap, before and after the upload", async () => {
    const tooBig = 50 * 1024 * 1024 + 1;
    expect((await request(app).post("/areas/health/drive/uploads").send({ name: "big", mimeType: "video/mp4", size: tooBig })).status).toBe(400);

    const started = await request(app).post("/areas/health/drive/uploads").send({ name: "liar", mimeType: "video/mp4", size: 10 });
    putFile(`drive/${started.body.item.id}`, tooBig);
    expect((await request(app).post(`/areas/health/drive/${started.body.item.id}/uploaded`)).status).toBe(400);
    expect(storedKeys()).toEqual([]);
  });

  it("are uploaded by members, opened by viewers", async () => {
    const file = await upload("/workspaces/pin");
    expect((await request(app).get(`/workspaces/pin/drive/${file.id}/download`).set(as("reader"))).status).toBe(200);
    expect((await request(app).post("/workspaces/pin/drive/uploads").set(as("reader")).send({ name: "x", mimeType: "text/plain", size: 1 })).status).toBe(403);
  });

  it("leave storage with their item, folder or space, and stay put when a project is shared", async () => {
    const folder = await add("/areas/health", { kind: "folder", name: "Scans" });
    await upload("/areas/health", { parentId: folder.id });
    const loose = await upload("/areas/health");
    await request(app).delete(`/areas/health/drive/${folder.id}`);
    expect(storedKeys()).toEqual([`drive/${loose.id}`]);
    await request(app).delete("/areas/health");
    expect(storedKeys()).toEqual([]);

    const plan = await upload("/projects/garden");
    await request(app).post("/projects/garden/share");
    expect((await request(app).get(`/projects/garden/drive/${plan.id}/download`)).status).toBe(200);
    await request(app).delete("/projects/garden");
    await upload("/workspaces/pin");
    await request(app).delete("/workspaces/pin");
    expect(storedKeys()).toEqual([]);
  });
});

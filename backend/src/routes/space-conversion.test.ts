import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";
import { fileKey, readFile } from "../test-support/fake-files";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../auth/account", () => ({
  callerAccount: async () => ({ email: "owner@example.com", displayName: null }),
}));

/** Changing a space's kind (SPACES.md). */
const app = createApp();
const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const find = (pk: string, sk: string) => allItems().find((item) => item.pk === pk && item.sk === sk);
const workspaceNamed = (name: string) => allItems().find((item) => item.type === "WORKSPACE" && item.name === name);

describe("making a project a Workspace", () => {
  beforeEach(() =>
    resetTable([
      { pk: me, sk: "AREA#work", type: "AREA", name: "Work", kind: "life" },
      { pk: me, sk: "PROJECT#app", type: "PROJECT", name: "Sample app", areaIds: ["work"] },
      { pk: me, sk: "TASK#ship", type: "TASK", name: "Ship it", projectId: "app", areaIds: [] },
      { pk: me, sk: "DRIVE#project:app#spec", type: "DRIVE_ITEM", kind: "note", name: "Spec", parentId: null, body: "v1", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
      // A shared Project in no Workspace, with Sam on it as Staff.
      { pk: "PROJECT#gala", sk: "METADATA", type: "PROJECT", name: "Gala" },
      { pk: "PROJECT#gala", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
      { pk: "PROJECT#gala", sk: "MEMBER#sam", type: "MEMBER", role: "staff", email: "sam@example.com" },
      { pk: me, sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP", areaIds: [] },
      { pk: "USER#sam", sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP" },
    ]),
  );

  it("puts a personal project, with its tasks and documents, in a new Workspace of the same name, out of its Area", async () => {
    const response = await request(app).post("/projects/app/make-workspace").expect(201);
    expect(response.body).toMatchObject({ name: "Sample app", role: "owner" });
    expect(response.body).not.toHaveProperty("areaIds");
    const workspaceId = response.body.id;

    expect(find(me, "PROJECT#app")).toBeUndefined();
    expect(find("PROJECT#app", "METADATA")).toMatchObject({ name: "Sample app", workspaceId });
    expect(find(`WORKSPACE#${workspaceId}`, "PROJECT#app")).toMatchObject({ name: "Sample app" });
    expect(find("PROJECT#app", "TASK#ship")).toMatchObject({ name: "Ship it" });
    expect(allItems().some((item) => item.pk === "PROJECT#app" && item.name === "Spec")).toBe(true);
    expect(find(me, `WORKSPACE_MEMBERSHIP#${workspaceId}`)?.areaIds).toBeUndefined();
    expect(find(me, "PROJECT_MEMBERSHIP#app")).toMatchObject({ areaIds: [] });
  });

  it("brings a shared project's people into the Workspace with their roles", async () => {
    const { body } = await request(app).post("/projects/gala/make-workspace").expect(201);
    expect(find(`WORKSPACE#${body.id}`, "MEMBER#sam")).toMatchObject({ role: "staff", email: "sam@example.com" });
    expect(find("USER#sam", `WORKSPACE_MEMBERSHIP#${body.id}`)).toBeDefined();
    expect(find("PROJECT#gala", "METADATA")).toMatchObject({ workspaceId: body.id });
  });

  it("is the owner's to do, and only once", async () => {
    await request(app).post("/projects/gala/make-workspace").set(as("sam")).expect(403);
    await request(app).post("/projects/gala/make-workspace").expect(201);
    await request(app).post("/projects/gala/make-workspace").expect(409);
    expect(allItems().filter((item) => item.type === "WORKSPACE" && item.name === "Gala")).toHaveLength(1);
    expect(workspaceNamed("Gala")).toBeDefined();
  });
});

describe("making a Workspace with no Projects a Project", () => {
  const at = "2026-12-18T09:41:00.000Z";
  beforeEach(() =>
    resetTable([
      { pk: "WORKSPACE#club", sk: "METADATA", type: "WORKSPACE", name: "Book club" },
      { pk: "WORKSPACE#club", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
      { pk: "WORKSPACE#club", sk: "MEMBER#sam", type: "MEMBER", role: "staff", email: "sam@example.com", displayName: "Sam" },
      { pk: me, sk: "WORKSPACE_MEMBERSHIP#club", type: "WORKSPACE_MEMBERSHIP", areaIds: ["fun"] },
      { pk: "USER#sam", sk: "WORKSPACE_MEMBERSHIP#club", type: "WORKSPACE_MEMBERSHIP", areaIds: ["hobbies"] },
      { pk: "WORKSPACE#club", sk: "DRIVE#list", type: "DRIVE_ITEM", kind: "note", name: "Reading list", parentId: null, body: "Dune", createdAt: at, updatedAt: at },
      { pk: "WORKSPACE#club", sk: "CHANNEL#general", type: "CHANNEL", name: "general" },
      { pk: "WORKSPACE#club", sk: `CHANNEL_MESSAGE#general#${at}_a`, type: "CHAT_MESSAGE", sentBy: "sam", text: "Next pick?", createdAt: at },
      { pk: "WORKSPACE#club", sk: "PRIVATE_CHAT#dm", type: "PRIVATE_CHAT_REF" },
      { pk: "PRIVATE_CHAT#dm", sk: "METADATA", type: "PRIVATE_CHAT", memberIds: [ME, "sam"] },
      { pk: "PRIVATE_CHAT#dm", sk: `MESSAGE#${at}_b`, type: "CHAT_MESSAGE", sentBy: ME, text: "Just between us", createdAt: at },
      { pk: me, sk: "PRIVATE_CHAT#dm", type: "PRIVATE_CHAT_LINK" },
      { pk: "USER#sam", sk: "PRIVATE_CHAT#dm", type: "PRIVATE_CHAT_LINK" },
    ]),
  );
  const notes = (pk: string) => allItems().filter((item) => item.pk === pk && item.type === "DRIVE_ITEM");

  it("keeps its people, roles and documents, archives its chats, and files it under no Area", async () => {
    const { body } = await request(app).post("/workspaces/club/make-project").expect(201);
    expect(body).toMatchObject({ id: "club", name: "Book club", shared: true, role: "owner", workspaceId: null, areaIds: [] });

    expect(find("PROJECT#club", "MEMBER#sam")).toMatchObject({ role: "staff" });
    expect(find("USER#sam", "PROJECT_MEMBERSHIP#club")?.areaIds ?? []).toEqual([]);
    expect(find("WORKSPACE#club", "METADATA")).toBeUndefined();
    expect(find(me, "WORKSPACE_MEMBERSHIP#club")).toBeUndefined();

    const shared = notes("PROJECT#club");
    expect(shared.find((item) => item.name === "Reading list")).toMatchObject({ body: "Dune" });
    const folder = shared.find((item) => item.name === "Archived from Book club")!;
    const general = shared.find((item) => item.name === "#general")!;
    expect(general).toMatchObject({ readOnly: true, parentId: folder.sk.replace("DRIVE#", "") });
    expect(general.body).toContain("**Sam** · 2026-12-18 09:41 UTC\nNext pick?");
    // The private chat is only its members', in their own Homes.
    expect(shared.some((item) => String(item.body ?? "").includes("Just between us"))).toBe(false);
    expect(notes(me).find((item) => item.name === "Private chat with Sam")?.body).toContain("Just between us");
    expect(notes("USER#sam").find((item) => String(item.name).startsWith("Private chat with"))?.body).toContain("Just between us");
    expect(find("PRIVATE_CHAT#dm", "METADATA")).toBeUndefined();
  });

  it("can't edit an archived transcript", async () => {
    await request(app).post("/workspaces/club/make-project").expect(201);
    const general = notes("PROJECT#club").find((item) => item.name === "#general")!;
    await request(app).put(`/projects/club/drive/${general.sk.replace("DRIVE#", "")}`).send({ body: "rewritten" }).expect(409);
  });

  it("only while it has no Projects, and only by its owner", async () => {
    await request(app).post("/workspaces/club/make-project").set(as("sam")).expect(403);
    resetTable([...allItems(), { pk: "WORKSPACE#club", sk: "PROJECT#gala", type: "WORKSPACE_PROJECT", name: "Gala" }] as never);
    await request(app).post("/workspaces/club/make-project").expect(409);
  });
});

describe("making a Workspace an Area", () => {
  const at = "2026-12-18T09:41:00.000Z";
  beforeEach(() =>
    resetTable([
      { pk: me, sk: "PRIORITY_LEVEL#calm", type: "PRIORITY_LEVEL", name: "Calm", order: 4 },
      { pk: me, sk: "AREA#fun", type: "AREA", name: "Fun", kind: "life", defaultPriorityLevelId: "calm" },
      { pk: "WORKSPACE#club", sk: "METADATA", type: "WORKSPACE", name: "Book club" },
      { pk: "WORKSPACE#club", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
      { pk: "WORKSPACE#club", sk: "MEMBER#sam", type: "MEMBER", role: "staff", email: "sam@example.com", displayName: "Sam" },
      { pk: me, sk: "WORKSPACE_MEMBERSHIP#club", type: "WORKSPACE_MEMBERSHIP", areaIds: ["fun"] },
      { pk: "USER#sam", sk: "WORKSPACE_MEMBERSHIP#club", type: "WORKSPACE_MEMBERSHIP" },
      { pk: "WORKSPACE#club", sk: "DRIVE#list", type: "DRIVE_ITEM", kind: "note", name: "Reading list", parentId: null, body: "Dune", createdAt: at, updatedAt: at },
      { pk: "WORKSPACE#club", sk: "TRACKER_ROW#r1", type: "TRACKER_ROW", tab: "programs", position: 1, cells: { name: "Gala night", deadlines: "May 22, \"maybe\"" } },
      { pk: "WORKSPACE#club", sk: `CHANNEL_MESSAGE#general#${at}_a`, type: "CHAT_MESSAGE", sentBy: "sam", text: "Next pick?", createdAt: at },
      // Its Project, with Dana on it directly and Sam through the Workspace.
      { pk: "WORKSPACE#club", sk: "PROJECT#gala", type: "WORKSPACE_PROJECT", name: "Gala" },
      { pk: "PROJECT#gala", sk: "METADATA", type: "PROJECT", name: "Gala", workspaceId: "club" },
      { pk: "PROJECT#gala", sk: "MEMBER#dana", type: "MEMBER", role: "staff", email: "dana@example.com" },
      { pk: "USER#dana", sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP" },
      { pk: "USER#sam", sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP", areaIds: ["sams"] },
    ]),
  );
  const areaItems = () => allItems().filter((item) => item.pk === me && item.sk.startsWith("DRIVE#area:club#"));

  it("makes a private Area of it, archives its chat and tracker, and keeps its Projects shared and filed there", async () => {
    const { body } = await request(app).post("/workspaces/club/make-area").expect(201);
    expect(body).toMatchObject({ id: "club", name: "Book club", kind: "life", defaultPriorityLevelId: "calm" });

    expect(find("WORKSPACE#club", "METADATA")).toBeUndefined();
    expect(find("USER#sam", "WORKSPACE_MEMBERSHIP#club")).toBeUndefined();
    expect(find("USER#sam", "PROJECT_MEMBERSHIP#gala")).toBeUndefined();

    expect(find("PROJECT#gala", "METADATA")?.workspaceId).toBeUndefined();
    expect(find("PROJECT#gala", `MEMBER#${ME}`)).toMatchObject({ role: "owner" });
    expect(find("PROJECT#gala", "MEMBER#dana")).toMatchObject({ role: "staff" });
    expect(find(me, "PROJECT_MEMBERSHIP#gala")).toMatchObject({ areaIds: ["club"] });

    const items = areaItems();
    expect(items.find((item) => item.name === "Reading list")).toMatchObject({ body: "Dune" });
    expect(items.find((item) => item.name === "#general")).toMatchObject({ readOnly: true });
    const sheet = items.find((item) => item.name === "Tracker - Programs.csv")!;
    expect(sheet).toMatchObject({ kind: "file", mimeType: "text/csv" });
    const csv = new TextDecoder().decode(await readFile(fileKey(sheet.sk.replace("DRIVE#area:club#", ""))));
    expect(csv.split("\r\n")[1]).toBe('Gala night,,,,,,"May 22, ""maybe""",,,,');
    expect(allItems().some((item) => item.sk.startsWith("TRACKER_ROW#"))).toBe(false);
  });

  it("is only its owner's to do", async () => {
    await request(app).post("/workspaces/club/make-area").set(as("sam")).expect(403);
  });
});

describe("making a project an Area", () => {
  beforeEach(() =>
    resetTable([
      { pk: me, sk: "PRIORITY_LEVEL#urgent", type: "PRIORITY_LEVEL", name: "Urgent", order: 1 },
      { pk: me, sk: "AREA#legal", type: "AREA", name: "Legal", kind: "life", defaultPriorityLevelId: "urgent" },
      { pk: me, sk: "PROJECT#case", type: "PROJECT", name: "Sample case", areaIds: ["legal"] },
      { pk: me, sk: "TASK#file", type: "TASK", name: "File the form", projectId: "case", areaIds: [], priorityLevelId: "urgent" },
      { pk: me, sk: "DEADLINE#project:case#hearing", type: "DEADLINE", name: "Sample hearing", date: "2027-02-01" },
      { pk: me, sk: "DRIVE#project:case#memo", type: "DRIVE_ITEM", kind: "note", name: "Memo", parentId: null, body: "notes", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
      // A shared project with Sam on it, and a tracker row.
      { pk: "PROJECT#gala", sk: "METADATA", type: "PROJECT", name: "Gala" },
      { pk: "PROJECT#gala", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "owner@example.com" },
      { pk: "PROJECT#gala", sk: "MEMBER#sam", type: "MEMBER", role: "staff", email: "sam@example.com" },
      { pk: me, sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP", areaIds: [] },
      { pk: "USER#sam", sk: "PROJECT_MEMBERSHIP#gala", type: "PROJECT_MEMBERSHIP" },
      { pk: "PROJECT#gala", sk: "TASK#seat", type: "TASK", name: "Seat the guests", projectId: "gala", assignedToUserId: "sam" },
      { pk: "PROJECT#gala", sk: "TRACKER_ROW#r1", type: "TRACKER_ROW", tab: "assets", position: 1, cells: { name: "Venue" } },
    ]),
  );

  it("makes the project's tasks the Area's own and moves its documents", async () => {
    const { body } = await request(app).post("/projects/case/make-area").expect(201);
    expect(body).toMatchObject({ id: "case", name: "Sample case", kind: "life", defaultPriorityLevelId: "urgent" });
    expect(find(me, "PROJECT#case")).toBeUndefined();
    expect(find(me, "TASK#file")).toMatchObject({ areaIds: ["case"], priorityLevelId: "urgent" });
    expect(find(me, "TASK#file")?.projectId).toBeUndefined();
    expect(find(me, "DRIVE#area:case#memo")).toMatchObject({ body: "notes" });
    expect(find(me, "DEADLINE#area:case#hearing")).toMatchObject({ name: "Sample hearing" });
  });

  it("takes everyone else off a shared project, archiving its tracker", async () => {
    await request(app).post("/projects/gala/make-area").expect(201);
    expect(find("PROJECT#gala", "METADATA")).toBeUndefined();
    expect(find("USER#sam", "PROJECT_MEMBERSHIP#gala")).toBeUndefined();
    expect(find(me, "TASK#seat")).toMatchObject({ areaIds: ["gala"] });
    expect(allItems().find((item) => item.pk === me && item.name === "Tracker - Assets.csv")).toMatchObject({ mimeType: "text/csv" });
  });

  it("refuses a Workspace's Project, a billed one, and anyone but the owner", async () => {
    await request(app).post("/projects/gala/make-area").set(as("sam")).expect(403);
    resetTable([...allItems(), { pk: me, sk: "TIME_ENTRY#t1", type: "TIME_ENTRY", projectId: "case" }] as never);
    await request(app).post("/projects/case/make-area").expect(409);
    resetTable([...allItems(), { pk: "PROJECT#gala", sk: "METADATA", type: "PROJECT", name: "Gala", workspaceId: "club" }] as never);
    await request(app).post("/projects/gala/make-area").expect(409);
  });
});

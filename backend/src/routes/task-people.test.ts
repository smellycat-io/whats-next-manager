import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { pushToPerson } from "../notify/push";
import { notifyTaskComment } from "../notify/task-comments";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, putItem, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../notify/push", async (original) => ({ ...(await original<typeof import("../notify/push")>()), pushToPerson: vi.fn(async () => undefined) }));
// Whoever claims invites signs in as Curt, with his verified email.
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ email: "Curt@example.com", emailVerified: true, displayName: "Curt" }) }));

/** A task's Lead and the people Involved (COLLABORATION.md, Task people). */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const brief = "/projects/maf/tasks/brief";
const CURT = "invite:curt@example.com";
const task = () => allItems().find((item) => item.sk === "TASK#brief")!;

beforeEach(() => {
  vi.mocked(pushToPerson).mockClear();
  resetTable([
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "staff", email: "sam@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#reader", type: "MEMBER", role: "viewer", email: "reader@example.com" },
    { pk: "USER#reader", sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP" },
    { pk: "WORKSPACE#pin", sk: "PROJECT#maf", type: "PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pin" },
    { pk: "PROJECT#maf", sk: "TASK#brief", type: "TASK", name: "Send the brief", status: "To Do", projectId: "maf", assignedToUserId: "sam" },
    // Curt is invited to the Workspace by email and hasn't joined.
    { pk: "INVITED_EMAIL#curt@example.com", sk: "workspace#pin", type: "INVITED_EMAIL", scopeKind: "workspace", scopeId: "pin", role: "staff", invitedBy: ME, invitedAt: "2026-12-29T00:00:00Z" },
    { pk: "WORKSPACE#pin", sk: "EMAIL_INVITE#curt@example.com", type: "EMAIL_INVITE", email: "curt@example.com", role: "staff", invitedBy: ME, invitedAt: "2026-12-29T00:00:00Z" },
  ]);
});

describe("a task's Lead and Involved", () => {
  it("adds people Involved besides the Lead, and changing the Lead leaves them", async () => {
    const involved = await request(app).put(brief).send({ involvedUserIds: ["reader", ME] });
    expect(involved.status).toBe(200);
    expect(involved.body).toMatchObject({ assignedToUserId: "sam", involvedUserIds: ["reader", ME] });

    await request(app).put(brief).send({ assignedToUserId: null }).expect(200);
    expect(task()).toMatchObject({ involvedUserIds: ["reader", ME] });
    expect(task()).not.toHaveProperty("assignedToUserId");
  });

  it("never makes someone both, and keeps each list to people on the Project", async () => {
    expect((await request(app).put(brief).send({ involvedUserIds: ["sam"] })).body.message).toBe("Someone can't be both the Lead and Involved");
    await request(app).put(brief).send({ involvedUserIds: [ME] }).expect(200);
    expect((await request(app).put(brief).send({ assignedToUserId: ME })).body.message).toBe("Someone can't be both the Lead and Involved");
    // A viewer can be Involved but can't lead; someone off the Project can be neither.
    expect((await request(app).put(brief).send({ assignedToUserId: "reader" })).body.message).toBe("The Lead must be someone on the Project who can take tasks");
    expect((await request(app).put(brief).send({ involvedUserIds: ["stranger"] })).body.message).toBe("Everyone Involved must be on the Project");
    expect((await request(app).post("/tasks").send({ name: "Mine", involvedUserIds: ["sam"] })).body.message).toBe("Only tasks in shared Projects have a Lead or people Involved");
  });

  it("can be someone invited who hasn't joined, listed with the Project's people; joining makes their tasks theirs", async () => {
    const people = (await request(app).get("/projects/maf/members?withInvited=1")).body;
    expect(people).toContainEqual(expect.objectContaining({ userId: CURT, email: "curt@example.com", role: "staff", pending: true }));
    // Only asked for: the people settings list invites on their own.
    expect((await request(app).get("/projects/maf/members")).body.some((each: { pending?: boolean }) => each.pending)).toBe(false);

    await request(app).put(brief).send({ assignedToUserId: CURT, involvedUserIds: ["sam"] }).expect(200);
    const other = (await request(app).post("/projects/maf/tasks").send({ name: "Book the hall", involvedUserIds: [CURT] })).body;
    expect(other.involvedUserIds).toEqual([CURT]);

    await request(app).post("/invites/claim").set(as("curt")).expect(200);
    expect(task()).toMatchObject({ assignedToUserId: "curt", involvedUserIds: ["sam"] });
    expect(allItems().find((item) => item.sk === `TASK#${other.id}`)).toMatchObject({ involvedUserIds: ["curt"] });
    // Their tasks reach them now.
    const mine = (await request(app).get("/tasks/mine?today=2026-12-29").set(as("curt"))).body;
    expect(mine.map((each: { name: string }) => each.name).sort()).toEqual(["Book the hall", "Send the brief"]);
  });

  it("lose someone whose invite is withdrawn", async () => {
    await request(app).put(brief).send({ assignedToUserId: CURT, involvedUserIds: ["sam"] }).expect(200);
    await request(app).delete("/workspaces/pin/members/invites/curt%40example.com").expect(204);
    expect(task()).toMatchObject({ involvedUserIds: ["sam"] });
    expect(task()).not.toHaveProperty("assignedToUserId");
  });

  it("reach those Involved, who hear about comments the way the Lead does", async () => {
    await request(app).put(brief).send({ involvedUserIds: ["reader"] }).expect(200);
    const mine = (await request(app).get("/tasks/mine?today=2026-12-29").set(as("reader"))).body;
    expect(mine.map((each: { name: string }) => each.name)).toEqual(["Send the brief"]);

    const { id } = (await request(app).post(`${brief}/comments`).send({ text: "Draft is up" })).body;
    await notifyTaskComment("PROJECT#maf", `TASK_UPDATE#${id}`);
    expect(vi.mocked(pushToPerson).mock.calls.map(([userId]) => userId).sort()).toEqual(["reader", "sam"]);
  });

  it("drop someone who leaves the Project from Involved, and give the tasks they led to the backup", async () => {
    putItem({ pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pin", backupAssigneeUserId: ME });
    await request(app).put(brief).send({ involvedUserIds: ["reader"] }).expect(200);
    putItem({ pk: "PROJECT#maf", sk: "TASK#deck", type: "TASK", name: "Polish the deck", projectId: "maf", assignedToUserId: "reader", involvedUserIds: ["sam"] });
    await request(app).delete("/workspaces/pin/members/reader").expect(204);
    expect(task()).toMatchObject({ assignedToUserId: "sam", involvedUserIds: [] });
    await request(app).delete("/workspaces/pin/members/sam").expect(204);
    expect(task()).toMatchObject({ assignedToUserId: ME, involvedUserIds: [] });
    expect(allItems().find((item) => item.sk === "TASK#deck")).toMatchObject({ involvedUserIds: [] });
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { createMeetSpace, meetAccountFor } from "../google/meet";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../google/meet", () => ({ createMeetSpace: vi.fn(), meetAccountFor: vi.fn() }));

/** A Workspace's Google Meet meetings — see MEETINGS.md. */
const app = createApp();
const makeSpace = vi.mocked(createMeetSpace);
const accountFor = vi.mocked(meetAccountFor);
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const SPACE = { name: "spaces/abc", meetingUri: "https://meet.google.com/abc-defg-hij", meetingCode: "abc-defg-hij" };

beforeEach(() => {
  makeSpace.mockReset().mockResolvedValue(SPACE);
  accountFor.mockReset().mockResolvedValue("meet@pin.example");
  resetTable([
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${TEST_USER_ID}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
    { pk: "WORKSPACE#pin", sk: "PROJECT#maf", type: "PROJECT", name: "MAF" },
  ]);
});

describe("Workspace meetings", () => {
  it("start a Meet as the Workspace's Google account, tagged to a Project, and list it", async () => {
    const started = await request(app).post("/workspaces/pin/meetings").send({ title: " MAF check-in ", projectId: "maf" });
    expect(started.status).toBe(201);
    expect(makeSpace).toHaveBeenCalledWith("pin");
    expect(started.body).toMatchObject({ title: "MAF check-in", projectId: "maf", meetingUri: SPACE.meetingUri, startedBy: TEST_USER_ID });
    expect(allItems().find((item) => item.type === "MEETING")).toMatchObject({ pk: "WORKSPACE#pin", spaceName: "spaces/abc" });

    const listed = await request(app).get("/workspaces/pin/meetings").set(as("reader"));
    expect(listed.body).toEqual({ account: "meet@pin.example", meetings: [expect.objectContaining({ id: started.body.id })] });
  });

  it("refuse viewers, agents, other Workspaces' Projects, and a Workspace with no Google account", async () => {
    expect((await request(app).post("/workspaces/pin/meetings").set(as("reader")).send({})).status).toBe(403);
    expect((await request(app).post("/workspaces/pin/meetings").set({ [TEST_ACTOR_HEADER]: "agent" }).send({})).status).toBe(404);
    expect((await request(app).post("/workspaces/pin/meetings").send({ projectId: "elsewhere" })).status).toBe(400);
    makeSpace.mockResolvedValueOnce(null);
    expect((await request(app).post("/workspaces/pin/meetings").send({})).status).toBe(409);
    expect(allItems().some((item) => item.type === "MEETING")).toBe(false);
  });
});

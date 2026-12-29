import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { TableItem } from "../db/client";
import { reachesMember } from "../lib/my-tasks";
import { sprintWindowEnd } from "../lib/tasks";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));

/** Which shared tasks reach each person — see COLLABORATION.md. */
const app = createApp();

const ME = TEST_USER_ID;
const settings = { showUnassignedToEveryone: true, unassignedPriorityCutoff: 3, includeUnassignedDueSoon: true, backupAssigneeUserId: null, joinable: false };
const reach = { userId: ME, role: "staff" as const, settings, windowEnd: "2026-12-21" };
const task = (fields: Record<string, unknown>): TableItem => ({ pk: "PROJECT#p", sk: "TASK#t", name: "t", ...fields });

describe("sprintWindowEnd", () => {
  it("is 14 days on, across a year end", () => {
    expect(sprintWindowEnd("2026-12-07")).toBe("2026-12-21");
    expect(sprintWindowEnd("2026-12-25")).toBe("2027-01-08");
  });
});

describe("reachesMember", () => {
  it("includes tasks assigned to the person, done or not, and never other people's", () => {
    expect(reachesMember(task({ assignedToUserId: ME, completed: true }), reach)).toBe(true);
    expect(reachesMember(task({ assignedToUserId: "someone", importance: 1 }), reach)).toBe(false);
    // Ones they made themselves (or their manager made for them) stay in sight while no one has them.
    expect(reachesMember(task({ createdBy: ME }), reach)).toBe(true);
    expect(reachesMember(task({ createdBy: ME, assignedToUserId: "someone" }), reach)).toBe(false);
    expect(reachesMember(task({ createdBy: ME, completed: true }), reach)).toBe(false);
  });

  it("includes open unassigned tasks at P3 or higher, or due within the window, overdue included", () => {
    expect(reachesMember(task({ importance: 3 }), reach)).toBe(true);
    expect(reachesMember(task({ importance: 4 }), reach)).toBe(false);
    expect(reachesMember(task({ deadline: "2026-12-21" }), reach)).toBe(true);
    expect(reachesMember(task({ deadline: "2026-11-01" }), reach)).toBe(true);
    expect(reachesMember(task({ deadline: "2026-12-22" }), reach)).toBe(false);
    expect(reachesMember(task({}), reach)).toBe(false);
    expect(reachesMember(task({ importance: 1, completed: true }), reach)).toBe(false);
  });

  it("follows the Project's settings", () => {
    expect(reachesMember(task({ importance: 5 }), { ...reach, settings: { ...settings, unassignedPriorityCutoff: 5 } })).toBe(true);
    expect(reachesMember(task({ deadline: "2026-12-10" }), { ...reach, settings: { ...settings, includeUnassignedDueSoon: false } })).toBe(false);
    expect(reachesMember(task({ importance: 1 }), { ...reach, settings: { ...settings, showUnassignedToEveryone: false } })).toBe(false);
  });

  it("gives viewers only what's assigned to them, which is nothing they can take", () => {
    expect(reachesMember(task({ importance: 1 }), { ...reach, role: "viewer" })).toBe(false);
  });
});

describe("GET /tasks/mine", () => {
  beforeEach(() =>
    resetTable([
      { pk: `USER#${ME}`, sk: "AREA#work", name: "Work", kind: "work", defaultPriorityLevelId: "safety" },
      { pk: `USER#${ME}`, sk: "PRIORITY_LEVEL#safety", name: "Safety", order: 1 },
      { pk: `USER#${ME}`, sk: "PROJECT_MEMBERSHIP#maf", areaIds: ["work"] },
      { pk: `USER#${ME}`, sk: "PROJECT_MEMBERSHIP#club", areaIds: [] },
      { pk: "PROJECT#maf", sk: "METADATA", name: "MAF" },
      { pk: "PROJECT#maf", sk: `MEMBER#${ME}`, role: "staff" },
      { pk: "PROJECT#maf", sk: "TASK#mine", name: "mine", projectId: "maf", assignedToUserId: ME },
      { pk: "PROJECT#maf", sk: "TASK#urgent", name: "urgent", projectId: "maf", importance: 1 },
      { pk: "PROJECT#maf", sk: "TASK#theirs", name: "theirs", projectId: "maf", assignedToUserId: "other", importance: 1 },
      { pk: "PROJECT#club", sk: "METADATA", name: "Book club", unassignedPriorityCutoff: 1 },
      { pk: "PROJECT#club", sk: `MEMBER#${ME}`, role: "owner" },
      { pk: "PROJECT#club", sk: "TASK#soon", name: "soon", projectId: "club", deadline: "2026-12-09" },
      { pk: "PROJECT#club", sk: "TASK#later", name: "later", projectId: "club", importance: 2, deadline: "2027-03-01" },
    ]),
  );

  it("gathers what reaches the user across Projects, on their own ladder for each", async () => {
    const response = await request(app).get("/tasks/mine?today=2026-12-07");
    expect(response.status).toBe(200);
    const byName = Object.fromEntries(response.body.map((t: { name: string; priorityLevelId: string | null }) => [t.name, t.priorityLevelId]));
    expect(byName).toEqual({ mine: "safety", urgent: "safety", soon: null });
  });

  it("uses the caller's date for the sprint window", async () => {
    const response = await request(app).get("/tasks/mine?today=2026-11-01");
    expect(response.body.map((t: { name: string }) => t.name).sort()).toEqual(["mine", "urgent"]);
  });

  it("is empty for someone on no Projects, and for an agent acting for the user", async () => {
    expect((await request(app).get("/tasks/mine").set(TEST_USER_HEADER, "stranger")).body).toEqual([]);
    expect((await request(app).get("/tasks/mine").set(TEST_ACTOR_HEADER, "agent")).body).toEqual([]);
  });

  it("rejects a malformed date", async () => {
    expect((await request(app).get("/tasks/mine?today=12/07/2026")).status).toBe(400);
  });
});

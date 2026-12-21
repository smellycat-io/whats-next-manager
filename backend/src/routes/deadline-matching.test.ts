import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { askClaude } from "../manager/claude";
import { matchWithClaude } from "../manager/deadline-matching";
import { TEST_ACTOR_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));

/** The manager matching deadlines to tasks (DEADLINES.md, Matching), with made-up sample data. */
const app = createApp();
const ME = TEST_USER_ID;
const claude = vi.mocked(askClaude);
const task = (id: string, name: string, fields: object = {}) => ({ pk: "PROJECT#maf", sk: `TASK#${id}`, type: "TASK", name, projectId: "maf", updatedAt: "2026-12-01T00:00:00Z", ...fields });

beforeEach(() => {
  claude.mockReset();
  resetTable([
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "Sample project" },
    { pk: "PROJECT#maf", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    task("deck", "Draft the board deck", { description: "Slides for the trustees" }),
    task("signer", "Set up who signs for spending"),
    task("carousel", "Follow up on the carousel sale"),
    task("old", "Long-finished chore", { completed: true, completedAt: "2025-01-01T00:00:00Z" }),
    { pk: `USER#${ME}`, sk: "AREA#home", type: "AREA", name: "Home", managerEngine: "ollama" },
    { pk: `USER#${ME}`, sk: "TASK#paint", type: "TASK", name: "Paint the fence", areaIds: ["home"], updatedAt: "2026-12-01T00:00:00Z" },
  ]);
});

/** The ref the prompt gave a task, read back from the prompt. */
const refFor = (prompt: string, name: string) => new RegExp(`^(t\\d+): ${name}`, "m").exec(prompt)?.[1];

/** Answers as Claude would: links and maybe, by task name. */
function claudeAnswers(links: string[], maybe: string[]) {
  claude.mockImplementationOnce(async (params) => {
    const prompt = params.messages[0].content as string;
    return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "x", name: "record_matches", input: { links: links.map((name) => refFor(prompt, name)), maybe: maybe.map((name) => refFor(prompt, name)) } }] } as never;
  });
}

const board = { name: "Board meeting", date: "2027-01-10", description: "The board deck is ready and we've decided who signs" };
const job = (deadlineId: string, space = { kind: "project" as const, id: "maf", ownerId: null }) => ({ space, deadlineId, userId: ME });
const listed = async (path = "/projects/maf") => (await request(app).get(`${path}/deadlines`).expect(200)).body[0];

describe("matching on Claude", () => {
  it("shows a new deadline as checking, then suggests the matches, clear ones first, linking none", async () => {
    const { body: added } = await request(app).post("/projects/maf/deadlines").send(board).expect(201);
    expect(added).toMatchObject({ matching: "working", matchedAt: null, suggestions: [] });

    claudeAnswers(["Draft the board deck", "Set up who signs for spending"], ["Follow up on the carousel sale"]);
    await matchWithClaude(job(added.id));

    const prompt = claude.mock.calls[0][0].messages[0].content as string;
    expect(prompt).toContain("What has to be true by then: The board deck is ready");
    expect(prompt).toContain("Draft the board deck — Slides for the trustees");
    expect(prompt).not.toContain("Long-finished chore");
    expect(claude.mock.calls[0][0]).toMatchObject({ model: "claude-haiku-5-5", tool_choice: { type: "tool", name: "record_matches" } });

    expect(await listed()).toMatchObject({ links: [], suggestions: ["deck", "signer", "carousel"], matching: null, matchedAt: expect.any(String) });
  });

  it("never links again a task someone unlinked, nor offers it", async () => {
    const { body: added } = await request(app).post("/projects/maf/deadlines").send(board).expect(201);
    claudeAnswers(["Draft the board deck"], []);
    await matchWithClaude(job(added.id));
    await request(app).put(`/projects/maf/deadlines/${added.id}/links/deck`).expect(200);
    await request(app).delete(`/projects/maf/deadlines/${added.id}/links/deck`).expect(204);

    await request(app).post(`/projects/maf/deadlines/${added.id}/match`).expect(200);
    claudeAnswers([], []);
    await matchWithClaude(job(added.id));
    expect(claude.mock.calls[1][0].messages[0].content).not.toContain("Draft the board deck");
    expect(await listed()).toMatchObject({ links: [], suggestions: [] });
  });

  it("links a suggestion once a person confirms it, as found by the manager", async () => {
    const { body: added } = await request(app).post("/projects/maf/deadlines").send(board).expect(201);
    claudeAnswers([], ["Follow up on the carousel sale"]);
    await matchWithClaude(job(added.id));
    await request(app).put(`/projects/maf/deadlines/${added.id}/links/carousel`).expect(200);
    await request(app).put(`/projects/maf/deadlines/${added.id}/links/deck`).expect(200);
    expect(await listed()).toMatchObject({ suggestions: [], links: [{ taskId: "carousel", source: "auto" }, { taskId: "deck", source: "manual" }] });
  });

  it("checks again when the date or description changes, not the name", async () => {
    const { body: added } = await request(app).post("/projects/maf/deadlines").send(board).expect(201);
    claudeAnswers([], []);
    await matchWithClaude(job(added.id));
    expect((await request(app).put(`/projects/maf/deadlines/${added.id}`).send({ name: "Renamed" }).expect(200)).body.matching).toBeNull();
    expect((await request(app).put(`/projects/maf/deadlines/${added.id}`).send({ description: "Something else" }).expect(200)).body.matching).toBe("working");
  });

  it("stops checking when Claude doesn't answer, linking nothing", async () => {
    const { body: added } = await request(app).post("/projects/maf/deadlines").send(board).expect(201);
    claude.mockRejectedValueOnce(new Error("overloaded"));
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    await matchWithClaude(job(added.id));
    expect(await listed()).toMatchObject({ matching: null, matchedAt: null, links: [] });
  });

  it("ignores refs it never gave", async () => {
    const { body: added } = await request(app).post("/projects/maf/deadlines").send(board).expect(201);
    claude.mockResolvedValueOnce({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "x", name: "record_matches", input: { links: ["t99", 3], maybe: "t1" } }] } as never);
    await matchWithClaude(job(added.id));
    expect(await listed()).toMatchObject({ links: [], suggestions: [], matching: null });
  });
});

describe("matching on the Mac", () => {
  const worker = { workerId: "mac" };
  // The Mac's worker acts for the person as their agent (AGENT-WORKERS.md).
  const asWorker = (path: string) => request(app).post(path).set({ [TEST_ACTOR_HEADER]: "agent" });

  it("queues it for the space's Mac, which claims the prompt and posts its answer", async () => {
    const { body: added } = await request(app).post("/areas/home/deadlines").send({ name: "Fence done", date: "2027-04-01", description: "The fence is painted" }).expect(201);
    expect(added.matching).toBe("queued");
    expect(claude).not.toHaveBeenCalled();

    const { body: claim } = await asWorker("/manager/matches/claim").send(worker).expect(200);
    expect(claim).toMatchObject({ system: expect.stringContaining("record_matches"), schema: { required: ["links", "maybe"] } });
    expect(claim.prompt).toContain("Paint the fence");
    await asWorker("/manager/matches/claim").send(worker).expect(204);

    await asWorker(`/manager/matches/${claim.matchId}`).send({ workerId: "other", links: [] }).expect(409);
    await asWorker(`/manager/matches/${claim.matchId}`).send({ ...worker, links: [refFor(claim.prompt, "Paint the fence")], maybe: [] }).expect(204);

    expect(await listed("/areas/home")).toMatchObject({ links: [], suggestions: ["paint"], matching: null });
    expect(allItems().some((item) => item.type === "MATCH_QUEUE")).toBe(false);
  });

  it("makes one run of two quick changes, and a failed run stops checking", async () => {
    const { body: added } = await request(app).post("/areas/home/deadlines").send({ name: "Fence done", date: "2027-04-01" }).expect(201);
    await request(app).put(`/areas/home/deadlines/${added.id}`).send({ description: "Painted" }).expect(200);
    expect(allItems().filter((item) => item.type === "MATCH_QUEUE")).toHaveLength(1);

    const { body: claim } = await asWorker("/manager/matches/claim").send(worker).expect(200);
    await asWorker(`/manager/matches/${claim.matchId}`).send({ ...worker, failed: true }).expect(204);
    expect(await listed("/areas/home")).toMatchObject({ matching: null, links: [] });
  });
});

import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_ACTOR_HEADER, TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { resetFiles } from "../test-support/fake-files";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../manager/reply-function", () => ({ invokeReplyFunction: vi.fn() }));

/**
 * A desk's manager (DESKS.md, How it works), answered on the local model
 * so no Claude call is needed: its chats, its context and write_report.
 * The wireframes' made-up sample desk.
 */
const app = createApp();
const ME = TEST_USER_ID;
const as = (userId: string) => ({ [TEST_USER_HEADER]: userId });
const worker = { [TEST_ACTOR_HEADER]: "agent" };
const WORKER = { workerId: "mac" };
const MAF = "/projects/maf";

beforeEach(() => {
  resetFiles();
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner" },
    { pk: "WORKSPACE#pmi", sk: "MEMBER#reader", type: "MEMBER", role: "viewer" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "Sample project" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "Sample project", workspaceId: "pmi", managerEngine: "ollama", managerAnsweredBy: ME },
    { pk: "PROJECT#maf", sk: "TASK#trustees", type: "TASK", name: "Ask two people to be trustees", projectId: "maf", status: "Backlog", deskId: "trust", description: "Two trustees at least." },
    { pk: "PROJECT#maf", sk: "TASK_UPDATE#trustees#2026-12-10T00:00:00Z", type: "TASK_UPDATE", text: "Asked the first one.", createdAt: "2026-12-10T00:00:00Z" },
    { pk: "PROJECT#maf", sk: "TASK#books", type: "TASK", name: "Close the books", projectId: "maf", status: "Backlog" },
    { pk: "PROJECT#maf", sk: "DESK#trust", type: "DESK", name: "Trust formation", covers: "The trust's form and trustees.", folderId: "trust-folder" },
    { pk: "PROJECT#maf", sk: "DRIVE#trust-folder", type: "DRIVE_ITEM", kind: "folder", name: "Trust formation", parentId: null, createdAt: "2026-12-01T00:00:00Z" },
    { pk: "PROJECT#maf", sk: "DRIVE#deed", type: "DRIVE_ITEM", kind: "note", name: "Draft deed", parentId: null, body: "Draft.", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
  ]);
});

async function ask(fields: object) {
  return (await request(app).post(`${MAF}/chats`).send(fields).expect(201)).body as { chat: { id: string; deskId: string | null }; messages: { id: string }[] };
}
const claim = () => request(app).post("/manager/claim").set(worker).send(WORKER);
const tool = (messageId: string, name: string, input: unknown) => request(app).post(`/manager/messages/${messageId}/tools`).set(worker).send({ ...WORKER, name, input });
const chatTitles = async (query = "") => (await request(app).get(`${MAF}/chats${query}`).expect(200)).body.map((chat: { title: string }) => chat.title);
const REPORT = {
  name: "How many trustees",
  body: "Two at least.\n\nStill to decide: who.",
  summary: [{ text: "Two trustees at least", source_id: "trustees" }, { text: "The deed is a draft" }],
  sources: [{ kind: "task", id: "trustees" }, { kind: "document", id: "deed" }, { kind: "elsewhere", id: "x" }],
};

describe("a desk's manager", () => {
  it("keeps a desk's chats on its desk, apart from the space's", async () => {
    const { chat } = await ask({ text: "What haven't we covered?", deskId: "trust" });
    expect(chat.deskId).toBe("trust");
    await ask({ text: "What is blocked?" });
    expect(await chatTitles()).toEqual(["What is blocked?"]);
    expect(await chatTitles("?deskId=trust")).toEqual(["What haven't we covered?"]);
    await request(app).post(`${MAF}/chats`).send({ text: "Hi", deskId: "nope" }).expect(404);
  });

  it("knows its desk: what it covers, its tasks with notes and progress, and its reports", async () => {
    await ask({ text: "Where are we?", deskId: "trust" });
    const { system, tools } = (await claim().expect(200)).body;
    expect(system).toContain('manager of the "Trust formation" desk');
    expect(system).toContain("What it covers: The trust's form and trustees.");
    expect(system).toContain("- Ask two people to be trustees (Backlog, id trustees)");
    expect(system).toContain("Notes: Two trustees at least.");
    expect(system).toContain("Progress 2026-12-10: Asked the first one.");
    expect(system).not.toContain("- Close the books (Backlog, id books)\n  ");
    expect(tools.map((each: { function: { name: string } }) => each.function.name)).toContain("write_report");
  });

  it("has no write_report in the space's own chats", async () => {
    const { messages } = await ask({ text: "Write a report" });
    const { tools } = (await claim().expect(200)).body;
    expect(tools.map((each: { function: { name: string } }) => each.function.name)).not.toContain("write_report");
    expect((await tool(messages[1].id, "write_report", REPORT)).body).toMatchObject({ isError: true, content: "write_report works only in a desk's chat" });
  });

  it("files a report in the desk's folder once the asker says Do it, with its summary and sources, and Undo deletes it", async () => {
    const { chat, messages } = await ask({ text: "Write a report on trustees", deskId: "trust" });
    const id = messages[1].id;
    await claim();
    expect((await tool(id, "write_report", REPORT)).body.isError).toBe(false);
    await request(app).post(`/manager/messages/${id}/reply`).set(worker).send({ ...WORKER, text: "Here's the report.", model: "qwen" }).expect(204);
    const proposed = (await request(app).get(`${MAF}/chats/${chat.id}/messages`)).body[1].actions[0];
    expect(proposed).toMatchObject({ kind: "report", status: "proposed", fields: { name: "How many trustees" } });
    expect(allItems().some((item) => item.name === "How many trustees")).toBe(false);

    await request(app).post(`${MAF}/chats/${chat.id}/messages/${id}/approve`).send({ index: 0 }).expect(200);
    const report = (await request(app).get(`${MAF}/drive`).expect(200)).body.find((item: { name: string }) => item.name === "How many trustees");
    expect(report).toMatchObject({
      kind: "note",
      parentId: "trust-folder",
      report: {
        deskId: "trust",
        summary: [{ text: "Two trustees at least", sourceId: "trustees" }, { text: "The deed is a draft", sourceId: null }],
        sources: [{ kind: "task", id: "trustees" }, { kind: "document", id: "deed" }],
        // The local model costs no AI jobs.
        jobsUsed: null,
      },
    });

    await request(app).post(`${MAF}/chats/${chat.id}/messages/${id}/undo`).send({ index: 0 }).expect(200);
    expect(allItems().some((item) => item.name === "How many trustees")).toBe(false);
  });

  it("writes a report and attaches it to the task it answers in one reply, once the asker says Do it to both", async () => {
    const { chat, messages } = await ask({ text: "Write a report on trustees", deskId: "trust" });
    const id = messages[1].id;
    await claim();
    const written = (await tool(id, "write_report", REPORT)).body.content as string;
    const reportId = /id ([\w-]+)\)/.exec(written)![1];
    expect((await tool(id, "attach_report", { task_id: "trustees", report_id: reportId, note: "Says how many trustees we need." })).body.isError).toBe(false);
    await request(app).post(`/manager/messages/${id}/reply`).set(worker).send({ ...WORKER, text: "Done.", model: "qwen" }).expect(204);
    const proposed = (await request(app).get(`${MAF}/chats/${chat.id}/messages`)).body[1].actions;
    expect(proposed[1]).toMatchObject({ kind: "report_attach", status: "proposed", fields: { name: "Ask two people to be trustees" } });

    await request(app).post(`${MAF}/chats/${chat.id}/messages/${id}/approve`).send({ all: true }).expect(200);
    const task = (await request(app).get(`${MAF}/tasks`).expect(200)).body.find((each: { id: string }) => each.id === "trustees");
    expect(task.reportId).toBe(reportId);
    const updates = (await request(app).get(`${MAF}/tasks/trustees/updates`).expect(200)).body;
    expect(updates.at(-1)).toMatchObject({ kind: "report", text: "Says how many trustees we need.", driveItemId: reportId });

    await request(app).post(`${MAF}/chats/${chat.id}/messages/${id}/undo`).send({ index: 1 }).expect(200);
    expect(allItems().find((item) => item.sk === "TASK#trustees")?.reportId ?? null).toBeNull();
    expect(allItems().some((item) => item.kind === "report")).toBe(false);
  });

  it("attaches only to tasks on the desk", async () => {
    const { chat, messages } = await ask({ text: "Attach it", deskId: "trust" });
    const id = messages[1].id;
    await claim();
    await tool(id, "attach_report", { task_id: "books", report_id: "deed", note: "No." });
    await request(app).post(`/manager/messages/${id}/reply`).set(worker).send({ ...WORKER, text: "Done.", model: "qwen" }).expect(204);
    const refused = await request(app).post(`${MAF}/chats/${chat.id}/messages/${id}/approve`).send({ index: 0 });
    expect(refused.status).toBe(409);
    expect(refused.body.error ?? refused.text).toContain("That task isn't on this desk");
  });

  it("is closed to people without the manager, like the space's own chats", async () => {
    await ask({ text: "Where are we?", deskId: "trust" });
    expect((await request(app).get(`${MAF}/chats?deskId=trust`).set(as("reader"))).status).toBeGreaterThanOrEqual(403);
    expect((await request(app).post(`${MAF}/chats`).set(as("reader")).send({ text: "Hi", deskId: "trust" })).status).toBeGreaterThanOrEqual(403);
  });
});

describe("a desk's gap check", () => {
  const desk = async () => (await request(app).get(`${MAF}/desks`).expect(200)).body.find((each: { id: string }) => each.id === "trust");

  it("runs as a desk chat that only reads, and keeps what it finds on the desk at once", async () => {
    const started = (await request(app).post(`${MAF}/desks/trust/gaps/check`).expect(201)).body;
    expect(started.chat).toMatchObject({ title: "Check for gaps", deskId: "trust" });
    const { messageId, system, tools } = (await claim().expect(200)).body;
    expect(system).toContain("This chat is a gap check");
    expect(tools.map((each: { function: { name: string } }) => each.function.name).sort()).toEqual(["read_document", "read_task", "read_tracker", "record_gaps", "search_documents"]);

    const recorded = await tool(messageId, "record_gaps", { gaps: [{ text: "Nothing on registering the trust", kind: "research" }, { text: "No task to open the bank account", kind: "task" }, { text: "Odd one", kind: "other" }] });
    expect(recorded.body).toMatchObject({ isError: false, content: "Recorded 2 gaps on the desk." });
    expect(await desk()).toMatchObject({ openQuestions: 2, gapsCheckedAt: expect.any(String), gaps: [expect.objectContaining({ kind: "research", handledAt: null }), expect.objectContaining({ kind: "task" })] });
    // Findings aren't a change to the space: nothing waits for an OK.
    expect(allItems().find((item) => item.messageId === messageId)?.actions ?? []).toEqual([]);
  });

  it("marks a gap handled, and the next check replaces the list", async () => {
    await request(app).post(`${MAF}/desks/trust/gaps/check`).expect(201);
    const { messageId } = (await claim()).body;
    await tool(messageId, "record_gaps", { gaps: [{ text: "Nothing on registering the trust", kind: "research" }] });
    const [gap] = (await desk()).gaps;
    const handled = (await request(app).put(`${MAF}/desks/trust/gaps/${gap.id}`).send({ handled: true }).expect(200)).body;
    expect(handled).toMatchObject({ openQuestions: 0, gaps: [{ id: gap.id, handledAt: expect.any(String) }] });
    await request(app).put(`${MAF}/desks/trust/gaps/nope`).send({ handled: true }).expect(404);
  });

  it("has no record_gaps in an ordinary desk chat", async () => {
    const { messages } = await ask({ text: "Any gaps?", deskId: "trust" });
    await claim();
    expect((await tool(messages[1].id, "record_gaps", { gaps: [] })).body).toMatchObject({ isError: true, content: "record_gaps works only in a desk's gap check" });
  });
});

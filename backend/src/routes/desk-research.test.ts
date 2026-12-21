import type Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { jobsThisMonth } from "../lib/ai-jobs";
import { askClaude } from "../manager/claude";
import { TEST_USER_ID } from "../test-support/fake-auth";
import { resetFiles } from "../test-support/fake-files";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../manager/claude", () => ({ askClaude: vi.fn() }));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ email: "me@example.com", displayName: null }) }));
// Writes each Claude reply in place, as the reply function would.
vi.mock("../manager/reply-function", async () => ({ invokeReplyFunction: (await import("../manager/reply")).writeReply }));

/**
 * A desk's manager on Claude (DESKS.md, Cost and Outside research): its
 * reports run on Sonnet, may search the web, and count as AI jobs. The
 * wireframes' made-up sample desk.
 */
const app = createApp();
const claude = vi.mocked(askClaude);
const ME = TEST_USER_ID;
const MAF = "/projects/maf";

function answer(content: unknown[], stop_reason: Anthropic.StopReason = "end_turn", container: string | null = null): Anthropic.Message {
  return {
    id: "msg",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5-5",
    content,
    stop_reason,
    stop_sequence: null,
    container: container && { id: container, expires_at: "2027-01-01T00:00:00Z" },
    usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}
const says = (text: string) => answer([{ type: "text", text, citations: null }]);
const calls = (name: string, input: Record<string, unknown>) => answer([{ type: "tool_use", id: `call-${name}`, name, input }], "tool_use");
const toolsOf = (call: number) => (claude.mock.calls[call][0].tools ?? []) as { name: string }[];
const toolNames = (call: number) => toolsOf(call).map((tool) => tool.name);

beforeEach(() => {
  resetFiles();
  claude.mockReset();
  resetTable([
    { pk: "WORKSPACE#pmi", sk: "METADATA", type: "WORKSPACE", name: "Sample org" },
    { pk: "WORKSPACE#pmi", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pmi", sk: "PROJECT#maf", type: "WORKSPACE_PROJECT", name: "Sample project" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "Sample project", workspaceId: "pmi", managerEngine: "claude" },
    { pk: "PROJECT#maf", sk: "TASK#trustees", type: "TASK", name: "Ask two people to be trustees", projectId: "maf", status: "Backlog", deskId: "trust" },
    { pk: "PROJECT#maf", sk: "DESK#trust", type: "DESK", name: "Trust formation", covers: "The trust's form and trustees.", folderId: "trust-folder" },
    { pk: "PROJECT#maf", sk: "DRIVE#trust-folder", type: "DRIVE_ITEM", kind: "folder", name: "Trust formation", parentId: null, createdAt: "2026-12-01T00:00:00Z" },
  ]);
});

async function ask(fields: object) {
  return (await request(app).post(`${MAF}/chats`).send(fields).expect(201)).body as { chat: { id: string }; messages: { id: string }[] };
}

describe("a desk's manager on Claude", () => {
  it("runs on Sonnet with web search, which the space's own chats and gap checks don't get", async () => {
    claude.mockResolvedValue(says("Here's what I found."));
    await ask({ text: "What do other trusts do?", deskId: "trust" });
    expect(claude.mock.calls[0][0].model).toBe("claude-sonnet-5-5");
    expect(toolNames(0)).toEqual(expect.arrayContaining(["write_report", "attach_report", "web_search"]));
    expect(toolsOf(0).find((tool) => tool.name === "web_search")).toEqual({ type: "web_search_20260318", name: "web_search", max_uses: 8 });
    expect(JSON.stringify(claude.mock.calls[0][0].system)).toContain("search the web with web_search");

    await ask({ text: "What is blocked?" });
    expect(claude.mock.calls[1][0].model).toBe("claude-haiku-5-5");
    expect(toolNames(1)).not.toContain("web_search");

    await request(app).post(`${MAF}/desks/trust/gaps/check`).expect(201);
    expect(toolNames(2)).not.toContain("web_search");
  });

  it("resumes a turn its searches paused, keeping the search's container", async () => {
    const searching = [{ type: "server_tool_use", id: "srv", name: "web_search", input: { query: "trust registration" } }];
    const paused = answer(searching, "pause_turn", "box-1");
    paused.usage.server_tool_use = { web_search_requests: 2, web_fetch_requests: 0 } as Anthropic.ServerToolUsage;
    claude.mockResolvedValueOnce(paused).mockResolvedValueOnce(says("Registration takes a few weeks."));
    const { chat } = await ask({ text: "How long does registering take?", deskId: "trust" });

    expect(claude).toHaveBeenCalledTimes(2);
    const resumed = claude.mock.calls[1][0];
    expect(resumed.container).toBe("box-1");
    expect(resumed.messages.at(-1)).toEqual({ role: "assistant", content: searching });
    expect((await request(app).get(`${MAF}/chats/${chat.id}/messages`)).body[1]).toMatchObject({ replyState: "done", text: "Registration takes a few weeks.", jobsUsed: 1 });
    // Searching made it research: one AI job.
    expect((await jobsThisMonth(ME)).used).toBe(1);
  });

  it("counts a reply that writes a report as an AI job, and the report keeps its web pages", async () => {
    claude
      .mockResolvedValueOnce(
        calls("write_report", {
          name: "Registering the trust",
          body: "It takes a few weeks.",
          summary: [{ text: "A few weeks", source_id: "https://example.org/trusts" }],
          sources: [{ kind: "web", id: "https://example.org/trusts", title: "Registering a trust" }, { kind: "web", id: "not a link" }, { kind: "task", id: "trustees" }],
        }),
      )
      .mockResolvedValueOnce(says("Report's ready for your OK."));
    const { chat, messages } = await ask({ text: "Write a report on registering", deskId: "trust" });
    const reply = (await request(app).get(`${MAF}/chats/${chat.id}/messages`)).body[1];
    expect(reply.jobsUsed).toBe(1);
    expect((await jobsThisMonth(ME)).used).toBe(1);

    await request(app).post(`${MAF}/chats/${chat.id}/messages/${messages[1].id}/approve`).send({ index: 0 }).expect(200);
    const report = allItems().find((item) => item.name === "Registering the trust");
    expect(report).toMatchObject({
      jobsUsed: 1,
      sources: [{ kind: "web", id: "https://example.org/trusts", title: "Registering a trust" }, { kind: "task", id: "trustees" }],
    });
  });

  it("counts a desk question answered without searching as no job, and a gap check as one", async () => {
    claude.mockResolvedValue(says("Nothing missing."));
    await ask({ text: "Where are we?", deskId: "trust" });
    expect((await jobsThisMonth(ME)).used).toBe(0);
    await request(app).post(`${MAF}/desks/trust/gaps/check`).expect(201);
    expect((await jobsThisMonth(ME)).used).toBe(1);
  });
});

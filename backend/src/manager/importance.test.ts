import { beforeEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { askClaude } from "./claude";
import { guessImportance } from "./importance";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("./claude", () => ({ askClaude: vi.fn() }));
const claude = vi.mocked(askClaude);
const says = (text: string) => ({ content: [{ type: "text", text }] }) as unknown as Anthropic.Message;

const task = (id: string, fields: Record<string, unknown>) => ({ pk: "PROJECT#maf", sk: `TASK#${id}`, type: "TASK", projectId: "maf", completed: false, ...fields });

beforeEach(() => {
  claude.mockReset();
  resetTable([task("new", { name: "Ask Ena and Tiffany to be trustees", deadline: "2026-12-18" }), task("old", { name: "Summer show offers", importance: 7 }), task("other", { name: "Elsewhere", importance: 1, projectId: "pen" })]);
});

describe("guessing a new task's importance", () => {
  it("asks with the task and its project's ranked neighbours, and sets the guess", async () => {
    claude.mockResolvedValueOnce(says("2"));
    await guessImportance("PROJECT#maf", "TASK#new");
    const prompt = claude.mock.calls[0][0].messages[0].content as string;
    expect(prompt).toContain("Ask Ena and Tiffany to be trustees");
    expect(prompt).toContain("- 7: Summer show offers");
    expect(prompt).not.toContain("Elsewhere");
    expect(allItems().find((item) => item.sk === "TASK#new")!.importance).toBe(2);
  });

  it("keeps it within 1–10, and leaves alone a task someone has ranked", async () => {
    claude.mockResolvedValueOnce(says("15"));
    await guessImportance("PROJECT#maf", "TASK#new");
    expect(allItems().find((item) => item.sk === "TASK#new")!.importance).toBe(10);
    await guessImportance("PROJECT#maf", "TASK#old");
    expect(claude).toHaveBeenCalledTimes(1);
  });
});

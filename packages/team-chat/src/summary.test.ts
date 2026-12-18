import { describe, expect, it } from "vitest";
import type { ChatMessage } from "life-dashboard-shared-types";
import { chatSummary, mergeMessages, type WorkspaceChats } from "./summary";

const message = (id: string, text = id) => ({ id, text }) as ChatMessage;
const unread = (count: number, mentions = 0) => ({ unread: count, mentions });

describe("mergeMessages", () => {
  it("adds new messages in id order and replaces ones it already has", () => {
    const merged = mergeMessages([message("b"), message("a")], [message("c"), message("b", "edited")]);
    expect(merged.map((each) => [each.id, each.text])).toEqual([
      ["a", "a"],
      ["b", "edited"],
      ["c", "c"],
    ]);
  });
});

describe("chatSummary", () => {
  it("counts every unread private message but only mentions in a channel, across Workspaces", () => {
    const pmi = { channels: [unread(5, 1)], privateChats: [unread(2)] } as unknown as WorkspaceChats;
    const pen = { channels: [unread(0)], privateChats: [unread(3)] } as unknown as WorkspaceChats;
    expect(chatSummary([pmi, pen, undefined])).toEqual({ unread: true, badge: 6 });
  });

  it("is quiet with nothing unread or nothing loaded", () => {
    expect(chatSummary([undefined])).toEqual({ unread: false, badge: 0 });
  });
});

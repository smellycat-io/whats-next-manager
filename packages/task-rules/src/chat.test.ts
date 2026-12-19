import { describe, expect, it } from "vitest";
import type { ChatMessage } from "life-dashboard-shared-types";
import { badgeCount, badgeText, groupMessages, mentionsName, privateChatName } from "./chat";

const message = (id: string, sentBy: string, createdAt: string): ChatMessage => ({ id, sentBy, text: id, mentions: [], createdAt, editedAt: null, deleted: false });

describe("groupMessages", () => {
  it("runs a sender's messages together, and starts again for someone else, a pause or a new day", () => {
    const groups = groupMessages([
      message("a", "sam", "2026-12-18T10:00:00"),
      message("b", "sam", "2026-12-18T10:04:00"),
      message("c", "kit", "2026-12-18T10:05:00"),
      message("d", "kit", "2026-12-18T10:20:00"),
      message("e", "kit", "2026-12-19T09:00:00"),
    ]);
    expect(groups.map((group) => [group.sentBy, group.day, group.messages.map((m) => m.id).join("")])).toEqual([
      ["sam", "2026-12-18", "ab"],
      ["kit", null, "c"],
      ["kit", null, "d"],
      ["kit", "2026-12-19", "e"],
    ]);
  });
});

describe("privateChatName", () => {
  it("names the other people", () => {
    const names: Record<string, string> = { sam: "Sam", kit: "Kit" };
    expect(privateChatName({ memberIds: ["me", "sam", "kit"] }, "me", (id) => names[id])).toBe("Sam, Kit");
    expect(privateChatName({ memberIds: ["me"] }, "me", (id) => names[id])).toBe("Just you");
  });
});

describe("badges", () => {
  it("count every private message but only a channel's @mentions, capped at 99+", () => {
    expect(badgeCount({ unread: 5, mentions: 1 }, true)).toBe(5);
    expect(badgeCount({ unread: 5, mentions: 1 }, false)).toBe(1);
    expect(badgeText(100)).toBe("99+");
  });
});

describe("mentionsName", () => {
  it("finds a project's name as a whole word, in any case", () => {
    expect(mentionsName("I'll start with the MAF tracker.", "MAF")).toBe(true);
    expect(mentionsName("maf is next", "MAF")).toBe(true);
    expect(mentionsName("Added to MAF.", "MAF")).toBe(true);
    expect(mentionsName("Ask What's Next about it", "What's Next")).toBe(true);
  });

  it("ignores the name inside another word, and an empty name", () => {
    expect(mentionsName("The MAFIA show", "MAF")).toBe(false);
    expect(mentionsName("anything", " ")).toBe(false);
  });
});

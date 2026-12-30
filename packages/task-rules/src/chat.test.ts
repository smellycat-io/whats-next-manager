import type { ManagerAction } from "life-dashboard-shared-types";
import { describe, expect, it } from "vitest";
import type { ChatMessage } from "life-dashboard-shared-types";
import { asksManager, badgeCount, badgeText, canUndoReport, groupMessages, mentionsName, privateChatName, senderName, titleWithCount, waitingCount } from "./chat";

const message = (id: string, sentBy: string, createdAt: string): ChatMessage => ({ id, sentBy, text: id, mentions: [], createdAt, editedAt: null, deleted: false });

describe("asksManager", () => {
  it("is @manager as a word, in any case", () => {
    expect(asksManager("@Manager when's the deadline?")).toBe(true);
    expect(asksManager("ok @manager")).toBe(true);
    expect(asksManager("email@manager.com")).toBe(false);
    expect(asksManager("@managers all")).toBe(false);
  });
});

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

describe("senderName", () => {
  it("says You, Manager, or the person's name", () => {
    const nameOf = (userId: string) => (userId === "sam" ? "Sam" : "Someone");
    expect(senderName("me", "me", nameOf)).toBe("You");
    expect(senderName("manager", "me", nameOf)).toBe("Manager");
    expect(senderName("sam", "me", nameOf)).toBe("Sam");
  });
});

const action = (status: ManagerAction["status"], approvable = false): ManagerAction => ({ kind: "task", fields: { name: "Call Ena" }, status, approvable, undoable: status === "done" });

describe("canUndoReport", () => {
  const report = { actions: [action("done")], undoUntil: "2026-12-19T12:00:00.000Z", undone: false };
  it("works for a day, once", () => {
    expect(canUndoReport(report, new Date("2026-12-19T11:00:00Z"))).toBe(true);
    expect(canUndoReport(report, new Date("2026-12-19T13:00:00Z"))).toBe(false);
    expect(canUndoReport({ ...report, undone: true }, new Date("2026-12-19T11:00:00Z"))).toBe(false);
  });

  it("waits until something has been confirmed", () => {
    expect(canUndoReport({ ...report, actions: [action("proposed", true)] }, new Date("2026-12-19T11:00:00Z"))).toBe(false);
  });
});

describe("waitingCount", () => {
  it("counts the changes still waiting for an OK", () => {
    expect(waitingCount([action("proposed", true), action("done"), action("declined"), action("proposed", true)])).toBe(2);
  });
});

describe("titleWithCount", () => {
  it("puts the unread count in front of the title", () => {
    expect(titleWithCount("What's Next", 0)).toBe("What's Next");
    expect(titleWithCount("What's Next", 3)).toBe("(3) What's Next");
  });
});

import { describe, expect, it } from "vitest";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { awaitingManager, commentAuthor, splitTaskLog } from "./comments";

const entry = (id: string, kind: TaskUpdate["kind"]): TaskUpdate => ({ id, taskId: "t1", kind, text: id, actorUserId: "me", createdAt: "2026-12-29T00:00:00Z" });

describe("splitTaskLog", () => {
  it("keeps comments apart from progress, each in order", () => {
    const log = [entry("a", "progress"), entry("b", "comment"), entry("c", "report"), entry("d", "comment")];
    expect(splitTaskLog(log)).toEqual({ comments: [log[1], log[3]], progress: [log[0], log[2]] });
  });
});

describe("awaitingManager", () => {
  const asked = Date.parse("2026-12-29T10:00:00Z");
  const fromManager = (at: string): TaskUpdate => ({ ...entry("m", "comment"), actorUserId: "manager", createdAt: at });

  it("waits until the manager's answer comes, for two minutes at most", () => {
    expect(awaitingManager(null, [])).toBe(false);
    expect(awaitingManager(asked, [], asked + 30_000)).toBe(true);
    expect(awaitingManager(asked, [fromManager("2026-12-29T09:00:00Z")], asked + 30_000)).toBe(true);
    expect(awaitingManager(asked, [fromManager("2026-12-29T10:00:20Z")], asked + 30_000)).toBe(false);
    expect(awaitingManager(asked, [], asked + 3 * 60_000)).toBe(false);
  });
});

describe("commentAuthor", () => {
  const members = [{ userId: "sam", displayName: null, email: "sam@example.com" }, { userId: "bo", displayName: "Bo Lee", email: null }];

  it("says You, a member's name, or Someone", () => {
    expect(commentAuthor("me", "me", members)).toBe("You");
    expect(commentAuthor("manager", "me", members)).toBe("Manager");
    expect(commentAuthor("sam", "me", members)).toBe("sam");
    expect(commentAuthor("bo", "me", members)).toBe("Bo Lee");
    expect(commentAuthor("gone", "me", members)).toBe("Someone");
  });
});

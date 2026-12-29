import { describe, expect, it } from "vitest";
import type { TaskUpdate } from "life-dashboard-shared-types";
import { commentAuthor, splitTaskLog } from "./comments";

const entry = (id: string, kind: TaskUpdate["kind"]): TaskUpdate => ({ id, taskId: "t1", kind, text: id, actorUserId: "me", createdAt: "2026-12-29T00:00:00Z" });

describe("splitTaskLog", () => {
  it("keeps comments apart from progress, each in order", () => {
    const log = [entry("a", "progress"), entry("b", "comment"), entry("c", "report"), entry("d", "comment")];
    expect(splitTaskLog(log)).toEqual({ comments: [log[1], log[3]], progress: [log[0], log[2]] });
  });
});

describe("commentAuthor", () => {
  const members = [{ userId: "sam", displayName: null, email: "sam@example.com" }, { userId: "bo", displayName: "Bo Lee", email: null }];

  it("says You, a member's name, or Someone", () => {
    expect(commentAuthor("me", "me", members)).toBe("You");
    expect(commentAuthor("sam", "me", members)).toBe("sam");
    expect(commentAuthor("bo", "me", members)).toBe("Bo Lee");
    expect(commentAuthor("gone", "me", members)).toBe("Someone");
  });
});

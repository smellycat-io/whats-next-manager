import { describe, expect, it } from "vitest";
import { dueLabel } from "./due";

describe("dueLabel", () => {
  const today = "2026-12-16";
  it("says how soon, with urgency for its color", () => {
    expect(dueLabel("2026-12-15", today)).toEqual({ label: "Overdue · Dec 15", urgency: "overdue" });
    expect(dueLabel("2026-12-16", today)).toEqual({ label: "Due today", urgency: "soon" });
    expect(dueLabel("2026-12-17T00:00:00Z", today)).toEqual({ label: "Due tomorrow", urgency: "soon" });
    expect(dueLabel("2026-12-19", today)).toEqual({ label: "Due Dec 19", urgency: "soon" });
    expect(dueLabel("2026-12-26", today)).toEqual({ label: "Due Dec 26", urgency: "later" });
    expect(dueLabel("2027-01-09", today)).toEqual({ label: "Due Jan 9, 2027", urgency: "later" });
  });

  it("never marks a done task urgent", () => {
    expect(dueLabel("2026-12-01", today, true)).toEqual({ label: "Due Dec 1", urgency: "later" });
  });
});


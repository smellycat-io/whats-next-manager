import { describe, expect, it } from "vitest";
import { dayMarks, monthTitle, monthWeeks, shiftMonth } from "./date-picker";

describe("the date picker", () => {
  it("lays a month out in weeks from Sunday", () => {
    const weeks = monthWeeks("2026-12");
    // Dec 1, 2026 is a Tuesday.
    expect(weeks[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(weeks.at(-1)).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(monthWeeks("2027-02").flat().filter(Boolean)).toHaveLength(28);
  });

  it("names and steps through months, across years", () => {
    expect(monthTitle("2026-12")).toBe("December 2026");
    expect([shiftMonth("2026-12", 1), shiftMonth("2027-01", -1), shiftMonth("2026-05", -5)]).toEqual(["2027-01", "2026-12", "2025-12"]);
  });

  it("marks today apart from the date that's set", () => {
    expect(dayMarks("2026-12-29", "2026-12-29", "2027-01-05")).toEqual({ today: true, set: false });
    expect(dayMarks("2027-01-05", "2026-12-29", "2027-01-05")).toEqual({ today: false, set: true });
    expect(dayMarks("2026-12-29", "2026-12-29", "2026-12-29")).toEqual({ today: true, set: true });
  });
});

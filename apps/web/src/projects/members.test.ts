import { describe, expect, it } from "vitest";
import { roleChangeSummary } from "./members";

describe("roleChangeSummary", () => {
  it("says what the new role allows", () => {
    expect(roleChangeSummary("Sam", "viewer", null)).toBe("Sam becomes Viewer: sees everything but the budget.");
    expect(roleChangeSummary("Sam", "none", "staff")).toBe("Sam will have no access here, though they stay on the Workspace.");
    expect(roleChangeSummary("Sam", "workspace", "staff")).toMatch(/^Sam goes back to their Workspace role, Staff: the team/);
    expect(roleChangeSummary(null, "viewer", null)).toBe("You become Viewer: sees everything but the budget.");
  });
});

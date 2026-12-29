import { describe, expect, it } from "vitest";
import { joinTargetLabel, roleAllows } from "./permissions";

describe("roleAllows", () => {
  it("says what a role can do in every section", () => {
    const staff = Object.fromEntries(roleAllows("staff").map(({ label, words }) => [label, words]));
    expect(staff).toMatchObject({ Tasks: "Can change", Budget: "No access", People: "Can see who's on it", "AI manager": "Can ask it", Chat: "Can post" });
    const viewer = Object.fromEntries(roleAllows("viewer").map(({ label, words }) => [label, words]));
    expect(viewer).toMatchObject({ Tasks: "Can see", "AI manager": "Can't ask it", Chat: "Can read" });
    expect(roleAllows("owner").find((row) => row.section === "settings")?.words).toBe("Can rename and delete it");
  });
});

describe("joinTargetLabel", () => {
  it("names a Project, or a desk with where it is", () => {
    expect(joinTargetLabel({ kind: "project", id: "b", name: "Beta", spaceName: "Org" })).toBe("Beta (Project)");
    expect(joinTargetLabel({ kind: "desk", id: "d", name: "Banking", spaceName: "Alpha" })).toBe("Banking desk · Alpha");
  });
});

import { describe, expect, it, vi } from "vitest";
import { normalizedEmail } from "./email-invites";

vi.mock("../db/client", () => import("../test-support/fake-table"));

describe("normalizedEmail", () => {
  it("trims and lower-cases an address", () => {
    expect(normalizedEmail("  Sam@Example.COM ")).toBe("sam@example.com");
    expect(normalizedEmail("a.b+c@mail.example.org")).toBe("a.b+c@mail.example.org");
  });

  it("refuses what isn't an address", () => {
    for (const bad of [undefined, 3, "", "sam", "sam@", "@example.com", "sam@example", "sam@.com", "sam@example.", "a@b@c.com", "sam smith@example.com", `${"a".repeat(250)}@b.co`]) {
      expect(() => normalizedEmail(bad)).toThrow("Enter an email address");
    }
  });

  it("answers at once on a long run of repeated characters", () => {
    const started = Date.now();
    expect(() => normalizedEmail("!.".repeat(50_000))).toThrow();
    expect(Date.now() - started).toBeLessThan(100);
  });
});

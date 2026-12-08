import { describe, expect, it } from "vitest";
import { joinLinkFor, joinTokenFromHash } from "./join-link";

describe("join links", () => {
  it("puts the token in the fragment and reads it back", () => {
    const link = joinLinkFor("project:p1:l1", { origin: "https://app.example", pathname: "/" });
    expect(link).toBe("https://app.example/#join=project%3Ap1%3Al1");
    expect(joinTokenFromHash(new URL(link).hash)).toBe("project:p1:l1");
  });

  it("finds nothing in other fragments", () => {
    expect(joinTokenFromHash("#project/p1")).toBeNull();
    expect(joinTokenFromHash("#join=")).toBeNull();
    expect(joinTokenFromHash("")).toBeNull();
  });
});

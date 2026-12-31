import { describe, expect, it } from "vitest";
import { PENDING_JOIN_MS, forgetJoinToken, joinLinkFor, joinTokenFromHash, pendingJoinToken, rememberJoinToken } from "./join-link";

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

describe("an invite opened while signed out", () => {
  const store = () => {
    const items = new Map<string, string>();
    return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  };

  it("is still there in a new tab, as after confirming a new account from its email", () => {
    const browser = store();
    rememberJoinToken("project:p1:l1", browser, 1000);
    expect(pendingJoinToken(browser, 1000 + 60_000)).toBe("project:p1:l1");
  });

  it("is dropped once joined, or after a day", () => {
    const browser = store();
    rememberJoinToken("project:p1:l1", browser, 0);
    forgetJoinToken(browser);
    expect(pendingJoinToken(browser, 1)).toBeNull();
    rememberJoinToken("project:p1:l1", browser, 0);
    expect(pendingJoinToken(browser, PENDING_JOIN_MS)).toBeNull();
    expect(browser.getItem("pendingJoin")).toBeNull();
  });

  it("ignores anything else kept under its name", () => {
    const browser = store();
    browser.setItem("pendingJoin", "not json");
    expect(pendingJoinToken(browser)).toBeNull();
  });
});

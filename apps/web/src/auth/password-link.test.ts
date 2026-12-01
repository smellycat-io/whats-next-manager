import { describe, expect, it } from "vitest";
import { passwordLinkFromHash } from "./password-link";

describe("passwordLinkFromHash", () => {
  it("reads the email and code, decoding the email", () => {
    expect(passwordLinkFromHash("#set-password?email=sam%2Btasks%40example.test&code=123456")).toEqual({
      email: "sam+tasks@example.test",
      code: "123456",
    });
  });

  it("ignores other pages and incomplete links", () => {
    expect(passwordLinkFromHash("")).toBeNull();
    expect(passwordLinkFromHash("#tasks")).toBeNull();
    expect(passwordLinkFromHash("#set-password?email=sam%40example.test")).toBeNull();
  });
});

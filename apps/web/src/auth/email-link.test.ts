import { describe, expect, it } from "vitest";
import { emailLinkFromHash } from "./email-link";

describe("emailLinkFromHash", () => {
  it("reads the email and code, decoding the email", () => {
    expect(emailLinkFromHash("#set-password?email=sam%2Btasks%40example.test&code=123456", "set-password")).toEqual({
      email: "sam+tasks@example.test",
      code: "123456",
    });
    expect(emailLinkFromHash("#verify?email=sam%40example.test&code=654321", "verify")).toEqual({
      email: "sam@example.test",
      code: "654321",
    });
  });

  it("ignores other pages and incomplete links", () => {
    expect(emailLinkFromHash("", "verify")).toBeNull();
    expect(emailLinkFromHash("#tasks", "verify")).toBeNull();
    expect(emailLinkFromHash("#verify?email=sam%40example.test&code=1", "set-password")).toBeNull();
    expect(emailLinkFromHash("#set-password?email=sam%40example.test", "set-password")).toBeNull();
  });
});

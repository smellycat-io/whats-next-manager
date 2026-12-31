import { describe, expect, it } from "vitest";
import { emailProblem, requestPasswordLink } from "./password-link";

const failing = (code: string) => () => Promise.reject(Object.assign(new Error("raw AWS text"), { code }));

describe("emailProblem", () => {
  it("asks for an email, then a full one", () => {
    expect(emailProblem("  ")).toBe("Enter your email.");
    for (const bad of ["sam@", "sam@example", "@example.com", "sam@example.", "sam@@example.com", "sam smith@example.com"]) {
      expect(emailProblem(bad)).toBe("Enter a full email address, like name@example.com.");
    }
    expect(emailProblem(" sam@example.com ")).toBeNull();
  });
});

describe("requestPasswordLink", () => {
  it("sends to the trimmed address and says so", async () => {
    let sentTo = "";
    const outcome = await requestPasswordLink(async (email) => void (sentTo = email), " sam@example.com ", true);
    expect(sentTo).toBe("sam@example.com");
    expect(outcome).toEqual({ sent: true, text: "We sent a link to sam@example.com. It may take a minute." });
  });

  it("stays neutral where Cognito hides whether the account exists", async () => {
    const outcome = await requestPasswordLink(async () => undefined, "sam@example.com", false);
    expect(outcome).toEqual({ sent: true, text: "If sam@example.com has an account, we sent it a link. It may take a minute." });
  });

  it("says when no account uses the email", async () => {
    expect(await requestPasswordLink(failing("UserNotFoundException"), "x@example.com", true)).toEqual({ sent: false, text: "No account uses that email." });
  });

  it("puts every failure in plain words, never AWS's text", async () => {
    const texts = await Promise.all(
      ["LimitExceededException", "InvalidParameterException", "NetworkError", "SomethingElse"].map(async (code) => (await requestPasswordLink(failing(code), "x@example.com", true)).text),
    );
    expect(texts).toEqual([
      "Too many tries for now. Wait a few minutes, then try again.",
      "That account isn't verified yet. Open the verify link we emailed when it was made.",
      "Couldn't reach What's Next. Check your connection and try again.",
      "Couldn't send the link. Try again in a minute.",
    ]);
    expect(texts.join(" ")).not.toContain("raw AWS text");
  });
});

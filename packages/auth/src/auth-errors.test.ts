import { describe, expect, it } from "vitest";
import { authErrorText } from "./auth-errors";

const failure = (code: string, message = "raw AWS text") => Object.assign(new Error(message), { code });

describe("authErrorText", () => {
  it("words each Cognito failure plainly, never with AWS's text", () => {
    expect(authErrorText(failure("NotAuthorizedException"))).toBe("That email and password don't match.");
    expect(authErrorText(failure("UsernameExistsException"))).toBe("An account already uses that email. Sign in instead.");
    expect(authErrorText(failure("ExpiredCodeException"))).toBe("That link has expired. Ask for a new one below.");
    expect(authErrorText(failure("TooManyRequestsException"))).toBe("Too many tries for now. Wait a few minutes, then try again.");
  });

  it("tells too many wrong passwords apart from one", () => {
    expect(authErrorText(failure("NotAuthorizedException", "Password attempts exceeded"))).toBe("Too many tries for now. Wait a few minutes, then try again.");
  });

  it("lets a screen word a code its own way, and falls back for anything else", () => {
    expect(authErrorText(failure("CodeMismatchException"), { CodeMismatchException: "That code doesn't match." })).toBe("That code doesn't match.");
    expect(authErrorText(failure("SomethingNew"))).toBe("Something went wrong. Try again in a minute.");
    expect(authErrorText(new Error("no code"), {}, "Couldn't send it.")).toBe("Couldn't send it.");
  });
});

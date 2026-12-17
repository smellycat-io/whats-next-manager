import { describe, expect, it } from "vitest";
import { connectRequestFromHash, deniedRedirect } from "./connect-link";

describe("connect links", () => {
  it("reads the request from the fragment", () => {
    expect(connectRequestFromHash("#connect?client_id=c&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&code_challenge=x&state=s")).toEqual({
      clientId: "c",
      redirectUri: "https://claude.ai/cb",
      codeChallenge: "x",
      state: "s",
    });
    expect(connectRequestFromHash("#connect?client_id=c")).toBeNull();
    expect(connectRequestFromHash("#join=abc")).toBeNull();
  });

  it("sends a refusal back with the state", () => {
    expect(deniedRedirect({ clientId: "c", redirectUri: "https://claude.ai/cb?x=1", codeChallenge: "x", state: "s" })).toBe("https://claude.ai/cb?x=1&error=access_denied&state=s");
  });
});

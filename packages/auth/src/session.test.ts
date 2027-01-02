import { afterEach, describe, expect, it, vi } from "vitest";
import { CognitoAccessToken, CognitoIdToken, CognitoRefreshToken, CognitoUser, CognitoUserSession } from "amazon-cognito-identity-js";
import { AuthSession, type TokenStorage } from "./session";

// Made-up tokens: the library only decodes them.
const CLIENT = "client123";
const jwt = (payload: object) => ["e30", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

/** Storage holding a sign-in from 61 minutes ago whose clock drift was measured `drift` seconds off. */
function storedSignIn(drift: number): TokenStorage {
  const now = Math.floor(Date.now() / 1000);
  const token = jwt({ iat: now - 3660, exp: now - 60, sub: "me" });
  const prefix = `CognitoIdentityServiceProvider.${CLIENT}`;
  const items = new Map<string, string>([
    [`${prefix}.LastAuthUser`, "me"],
    [`${prefix}.me.accessToken`, token],
    [`${prefix}.me.idToken`, token],
    [`${prefix}.me.refreshToken`, "refresh"],
    [`${prefix}.me.clockDrift`, String(drift)],
  ]);
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: (key) => void items.delete(key), clear: () => items.clear() };
}

const session = (drift: number) => new AuthSession({ userPoolId: "us-east-1_test", clientId: CLIENT, storage: storedSignIn(drift) });

afterEach(() => vi.restoreAllMocks());

describe("an access token the library still thinks good", () => {
  it("is handed out expired when the clock drift it measured is off, as after a laptop slept mid-refresh", async () => {
    // Nothing refreshes: the library judges the expired token valid by its stored drift.
    const refresh = vi.spyOn(CognitoUser.prototype, "refreshSession");
    const token = await session(1200).getAccessToken();
    expect(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp).toBeLessThan(Date.now() / 1000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("is replaced by refreshAccessToken, whatever the drift says", async () => {
    const fresh = jwt({ iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
    vi.spyOn(CognitoUser.prototype, "refreshSession").mockImplementation((_token, callback) =>
      callback(null, new CognitoUserSession({ AccessToken: new CognitoAccessToken({ AccessToken: fresh }), IdToken: new CognitoIdToken({ IdToken: fresh }), RefreshToken: new CognitoRefreshToken({ RefreshToken: "refresh" }) })),
    );
    await expect(session(1200).refreshAccessToken()).resolves.toBe(fresh);
  });

  it("can't be renewed once the refresh token has expired: null, not Cognito's words", async () => {
    vi.spyOn(CognitoUser.prototype, "refreshSession").mockImplementation((_token, callback) =>
      callback(Object.assign(new Error("Refresh Token has expired"), { code: "NotAuthorizedException" }), null as never),
    );
    await expect(session(1200).refreshAccessToken()).resolves.toBeNull();
  });

  it("is passed on as a network failure when Cognito can't be reached", async () => {
    vi.spyOn(CognitoUser.prototype, "refreshSession").mockImplementation((_token, callback) => callback(Object.assign(new Error("Network error"), { code: "NetworkError" }), null as never));
    await expect(session(1200).refreshAccessToken()).rejects.toThrow("Network error");
  });
});

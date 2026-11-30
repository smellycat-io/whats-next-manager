import { ApiClient } from "life-dashboard-api-client";
import { AuthSession } from "./auth/session";
import { config } from "./config";

// One session and one client for the whole app, so every screen shares the
// same tokens.
export const authSession = new AuthSession(config);

export const api = new ApiClient({
  baseUrl: config.apiUrl,
  getAccessToken: () => authSession.getAccessToken(),
});

/** The text to show a person for a failed call. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

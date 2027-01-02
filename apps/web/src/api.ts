import { ApiClient } from "life-dashboard-api-client";
import { AuthSession } from "life-dashboard-auth";
import { config } from "./config";

// One session and one client for the whole app, so every screen shares the
// same tokens.
export const authSession = new AuthSession({ userPoolId: config.userPoolId, clientId: config.webClientId });

export const api = new ApiClient({
  baseUrl: config.apiUrl,
  getAccessToken: () => authSession.getAccessToken(),
  refreshAccessToken: () => authSession.refreshAccessToken(),
});

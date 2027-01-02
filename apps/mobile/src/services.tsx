import { createContext, useContext } from "react";
import { ApiClient } from "life-dashboard-api-client";
import { AuthSession, type TokenStorage } from "life-dashboard-auth";
import type { AppConfig } from "./config";

/** One session and one API client for the whole app, so every screen shares the same tokens. */
export interface Services {
  authSession: AuthSession;
  api: ApiClient;
}

export function createServices(config: AppConfig, storage: TokenStorage): Services {
  const authSession = new AuthSession({ userPoolId: config.userPoolId, clientId: config.mobileClientId, storage });
  const api = new ApiClient({ baseUrl: config.apiUrl, getAccessToken: () => authSession.getAccessToken(), refreshAccessToken: () => authSession.refreshAccessToken() });
  return { authSession, api };
}

const ServicesContext = createContext<Services | null>(null);

export const ServicesProvider = ServicesContext.Provider;

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("useServices must be used inside a ServicesProvider");
  return services;
}

import { RequestHandler } from "express";

const ALLOWED_METHODS = "GET,POST,PUT,DELETE,OPTIONS";
const ALLOWED_HEADERS = "Authorization,Content-Type";
const PREFLIGHT_CACHE_SECONDS = "600";

/** The browser origins allowed to call the API, from CORS_ALLOWED_ORIGINS (comma-separated). */
export function allowedOriginsFromEnv(): string[] {
  return (process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * CORS for the web app (see ARCHITECTURE.md). Only allowlisted origins get
 * CORS headers. Deployed, API Gateway answers preflights itself with the
 * same allowlist (infra api-construct.ts), so they never run the Lambda;
 * this answers them for local runs. The web app sends tokens in the
 * Authorization header, not cookies, so credentials stay off.
 */
export function cors(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) {
      next();
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    if (req.method !== "OPTIONS") {
      next();
      return;
    }
    res.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS);
    res.setHeader("Access-Control-Allow-Headers", ALLOWED_HEADERS);
    res.setHeader("Access-Control-Max-Age", PREFLIGHT_CACHE_SECONDS);
    res.status(204).end();
  };
}

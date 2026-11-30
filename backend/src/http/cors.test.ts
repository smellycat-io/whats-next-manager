import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { allowedOriginsFromEnv, cors } from "./cors";

const WEB_ORIGIN = "http://localhost:5173";

function appAllowing(origins: string[]) {
  const app = express();
  app.use(cors(origins));
  app.get("/tasks", (_req, res) => {
    res.json([]);
  });
  return app;
}

describe("cors", () => {
  const app = appAllowing([WEB_ORIGIN]);

  it("answers an allowed origin's preflight without reaching the routes", async () => {
    const response = await request(app).options("/tasks").set("Origin", WEB_ORIGIN);
    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(WEB_ORIGIN);
    expect(response.headers["access-control-allow-headers"]).toBe("Authorization,Content-Type");
    expect(response.headers["access-control-allow-methods"]).toBe("GET,POST,PUT,DELETE,OPTIONS");
  });

  it("adds the allowed origin to ordinary responses", async () => {
    const response = await request(app).get("/tasks").set("Origin", WEB_ORIGIN);
    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(WEB_ORIGIN);
    expect(response.headers.vary).toBe("Origin");
  });

  it("gives other origins no CORS headers", async () => {
    const preflight = await request(app).options("/tasks").set("Origin", "https://evil.example");
    expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();
    const get = await request(app).get("/tasks").set("Origin", "https://evil.example");
    expect(get.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("leaves requests without an Origin alone", async () => {
    const response = await request(app).get("/tasks");
    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("allowedOriginsFromEnv", () => {
  afterEach(() => {
    delete process.env.CORS_ALLOWED_ORIGINS;
  });

  it("splits and trims the comma-separated list", () => {
    process.env.CORS_ALLOWED_ORIGINS = "http://localhost:5173, https://d123.cloudfront.net";
    expect(allowedOriginsFromEnv()).toEqual(["http://localhost:5173", "https://d123.cloudfront.net"]);
  });

  it("allows no origins when unset", () => {
    expect(allowedOriginsFromEnv()).toEqual([]);
  });
});

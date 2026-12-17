import { createHash } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { TEST_USER_HEADER, TEST_USER_ID } from "../test-support/fake-auth";
import { allItems, resetTable } from "../test-support/fake-table";

vi.mock("../auth/current-user", () => import("../test-support/fake-auth"));
vi.mock("../db/client", () => import("../test-support/fake-table"));
vi.mock("../storage/files", () => import("../test-support/fake-files"));
vi.mock("../auth/account", () => ({ callerAccount: async () => ({ email: "me@example.com", displayName: null }) }));
const sent = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../lib/mailer", () => ({ sendEmail: sent }));

/** Connecting someone's own Claude through OAuth, and its MCP tools — AGENT.md, Claude connector. */
const app = createApp();
const ME = TEST_USER_ID;
const me = `USER#${ME}`;
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "a-long-random-verifier-for-pkce-that-is-at-least-43-characters";
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

beforeEach(() => {
  process.env.WEB_ORIGIN = "https://whatsnext.example";
  resetTable([
    { pk: me, sk: "AREA#health", type: "AREA", name: "Health" },
    { pk: me, sk: "TASK#walk", type: "TASK", name: "Walk daily", areaIds: ["health"], status: "Backlog", completed: false, subtasks: [] },
    { pk: me, sk: "WORKSPACE_MEMBERSHIP#pin", type: "WORKSPACE_MEMBERSHIP" },
    { pk: "WORKSPACE#pin", sk: "METADATA", type: "WORKSPACE", name: "PIN" },
    { pk: "WORKSPACE#pin", sk: `MEMBER#${ME}`, type: "MEMBER", role: "owner", email: "me@example.com" },
    { pk: "WORKSPACE#pin", sk: "MEMBER#sam", type: "MEMBER", role: "member", email: "sam@example.com" },
    { pk: "WORKSPACE#pin", sk: "PROJECT#maf", type: "PROJECT", name: "MAF" },
    { pk: "PROJECT#maf", sk: "METADATA", type: "PROJECT", name: "MAF", workspaceId: "pin" },
  ]);
});

async function register() {
  const response = await request(app).post("/oauth/register").send({ client_name: "Claude", redirect_uris: [CALLBACK] });
  expect(response.status).toBe(201);
  return response.body.client_id as string;
}

async function connect(): Promise<{ clientId: string; tokens: { access_token: string; refresh_token: string } }> {
  const clientId = await register();
  const approved = await request(app).post("/connections/approve").send({ clientId, redirectUri: CALLBACK, codeChallenge: CHALLENGE, state: "xyz" });
  const back = new URL(approved.body.redirectTo);
  expect(back.searchParams.get("state")).toBe("xyz");
  const tokens = await request(app)
    .post("/oauth/token")
    .type("form")
    .send({ grant_type: "authorization_code", code: back.searchParams.get("code")!, code_verifier: VERIFIER, client_id: clientId, redirect_uri: CALLBACK });
  expect(tokens.status).toBe(200);
  return { clientId, tokens: tokens.body };
}

const rpc = (token: string, method: string, params: Record<string, unknown> = {}) =>
  request(app).post("/mcp").set("Authorization", `Bearer ${token}`).send({ jsonrpc: "2.0", id: 1, method, params });
const call = async (token: string, name: string, args: Record<string, unknown> = {}) => (await rpc(token, "tools/call", { name, arguments: args })).body.result;
const text = (result: { content: { text: string }[] }) => result.content.map((block) => block.text).join("\n");

describe("connecting Claude", () => {
  it("publishes where to sign in", async () => {
    expect((await request(app).get("/.well-known/oauth-protected-resource")).body).toEqual(
      expect.objectContaining({ resource: "https://whatsnext.example/mcp", authorization_servers: ["https://whatsnext.example"] }),
    );
    expect((await request(app).get("/.well-known/oauth-authorization-server")).body).toMatchObject({
      registration_endpoint: "https://whatsnext.example/oauth/register",
      code_challenge_methods_supported: ["S256"],
    });
    const unauthenticated = await request(app).post("/mcp").send({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers["www-authenticate"]).toContain('resource_metadata="https://whatsnext.example/.well-known/oauth-protected-resource"');
  });

  it("sends the person to the app to approve, but only for a registered client and address", async () => {
    const clientId = await register();
    const query = { response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: CHALLENGE, code_challenge_method: "S256", state: "s" };
    const sent = await request(app).get("/oauth/authorize").query(query);
    expect(sent.status).toBe(302);
    expect(sent.headers.location).toMatch(/^https:\/\/whatsnext\.example\/#connect\?client_id=/);
    expect((await request(app).get("/oauth/authorize").query({ ...query, redirect_uri: "https://evil.example/cb" })).status).toBe(401);
    for (const elsewhere of ["http://evil.example/cb", "https://evil.example/cb", "https://claude.ai.evil.example/cb", "https://user@claude.ai/cb"]) {
      expect((await request(app).post("/oauth/register").send({ redirect_uris: [elsewhere] })).body.error).toBe("invalid_redirect_uri");
    }
    expect((await request(app).post("/oauth/register").send({ redirect_uris: ["http://localhost:33418/callback"] })).status).toBe(201);
    expect((await request(app).get("/oauth/authorize").query({ ...query, resource: "https://other.example/mcp" })).status).toBe(400);
    expect((await request(app).get("/oauth/authorize").query({ ...query, resource: "https://whatsnext.example/mcp" })).status).toBe(302);
    expect((await request(app).get(`/connections/clients/${clientId}`)).body).toEqual({ name: "Claude" });
  });

  it("swaps a code for tokens once, with the right verifier, and refreshes", async () => {
    const clientId = await register();
    const approved = await request(app).post("/connections/approve").send({ clientId, redirectUri: CALLBACK, codeChallenge: CHALLENGE });
    const code = new URL(approved.body.redirectTo).searchParams.get("code")!;
    const swap = (verifier: string) => request(app).post("/oauth/token").type("form").send({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: CALLBACK });
    expect((await swap("wrong-verifier")).body.error).toBe("invalid_grant");
    // A failed swap spends the code too.
    expect((await swap(VERIFIER)).body.error).toBe("invalid_grant");

    const connected = await connect();
    const { tokens } = connected;
    const refreshed = await request(app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: connected.clientId });
    expect(refreshed.body.access_token).toBeDefined();
    expect(allItems().some((item) => JSON.stringify(item).includes(tokens.access_token))).toBe(false);

    // Using the spent refresh token again ends the connection: someone else has a copy.
    expect((await request(app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: tokens.refresh_token })).body.error).toBe("invalid_grant");
    expect((await rpc(refreshed.body.access_token, "ping")).status).toBe(401);
    expect((await request(app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: refreshed.body.refresh_token })).body.error).toBe("invalid_grant");
  });

  it("forgets apps nobody approves, and tells the person about a new connection", async () => {
    const unused = await register();
    expect(allItems().find((item) => item.pk === `OAUTH_CLIENT#${unused}`)?.ttl).toEqual(expect.any(Number));
    const { clientId } = await connect();
    expect(allItems().find((item) => item.pk === `OAUTH_CLIENT#${clientId}`)?.ttl).toBeUndefined();
    expect(sent).toHaveBeenCalledWith(expect.objectContaining({ to: "me@example.com", subject: "Claude was connected to your What's Next" }));
  });

  it("lists connections, and a removed one stops working", async () => {
    const { tokens } = await connect();
    const listed = (await request(app).get("/connections")).body;
    expect(listed).toEqual([expect.objectContaining({ clientName: "Claude" })]);
    expect((await rpc(tokens.access_token, "ping")).body.result).toEqual({});
    await request(app).delete(`/connections/${listed[0].id}`).expect(204);
    expect((await rpc(tokens.access_token, "ping")).status).toBe(401);
    expect((await request(app).get("/connections").set(TEST_USER_HEADER, "sam")).body).toEqual([]);
  });
});

describe("Claude's tools", () => {
  it("introduces itself and its tools", async () => {
    const { tokens } = await connect();
    const started = (await rpc(tokens.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude" } })).body.result;
    expect(started).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "whats-next" }, capabilities: { tools: {} } });
    expect(started.instructions).toContain("Tracker conventions");
    const tools = (await rpc(tokens.access_token, "tools/list")).body.result.tools;
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual(expect.arrayContaining(["list_spaces", "open_space", "my_tasks", "update_task", "log_time", "add_task", "read_tracker"]));
    expect(tools.find((tool: { name: string }) => tool.name === "add_task").inputSchema.required).toEqual(["space", "name"]);
    expect((await request(app).post("/mcp").set("Authorization", `Bearer ${tokens.access_token}`).send({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
  });

  it("works across the person's spaces, shared ones included, as them", async () => {
    const { tokens } = await connect();
    const token = tokens.access_token;
    const spaces = text(await call(token, "list_spaces"));
    expect(spaces).toContain("- Health: area:health");
    expect(spaces).toContain("- PIN (owner): workspace:pin\n  - Project MAF: project:maf");

    const added = await call(token, "add_task", { space: "workspace:pin", name: "Send MAF the brief", project_id: "maf", assignee_email: "sam@example.com", deadline: "2027-01-05" });
    expect(added.isError).toBe(false);
    const task = allItems().find((item) => item.name === "Send MAF the brief")!;
    expect(task).toMatchObject({ pk: "PROJECT#maf", assignedToUserId: "sam", createdBy: ME });

    expect(text(await call(token, "open_space", { space: "workspace:pin" }))).toContain("- Send MAF the brief (Backlog, due 2027-01-05, assigned to sam@example.com, in MAF, id ");
    const taskId = task.sk.replace("TASK#", "");
    expect(text(await call(token, "update_task", { task_id: taskId, project_id: "maf", status: "Done" }))).toContain("Updated");
    expect(allItems().find((item) => item.sk === task.sk)).toMatchObject({ status: "Done", completed: true });

    expect(text(await call(token, "my_tasks"))).toContain("Walk daily (Backlog, task_id walk)");
    await call(token, "update_task", { task_id: "walk", deadline: "2027-02-01" });
    expect(allItems().find((item) => item.sk === "TASK#walk")).toMatchObject({ deadline: "2027-02-01" });
  });

  it("hands refusals back to Claude as tool errors", async () => {
    const { tokens } = await connect();
    const nowhere = await call(tokens.access_token, "add_task", { space: "workspace:elsewhere", name: "x" });
    expect(nowhere).toMatchObject({ isError: true, content: [{ text: "Workspace not found" }] });
    expect((await call(tokens.access_token, "add_task", { space: "health", name: "x" })).isError).toBe(true);
    expect((await call(tokens.access_token, "update_task", { task_id: "nope", name: "x" })).content[0].text).toBe("Task not found");
  });
});

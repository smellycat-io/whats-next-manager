import express, { ErrorRequestHandler, Express, Request, Response, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { forbidden, notFound } from "../http/errors";
import { bodyOf } from "../http/request-body";
import { FILING_GUIDE } from "../manager/conversation";
import { callerAccount } from "../auth/account";
import { audit } from "../lib/audit";
import { sendEmail } from "../lib/mailer";
import { OAuthError, approve, assertAuthorizationFields, checkAuthorization, exchange, getClient, listConnections, mcpResource, registerClient, revokeConnection, userOfAccessToken, webOrigin } from "./oauth";
import { CONNECTOR_TOOLS, callTool } from "./tools";

/**
 * The Claude connector (AGENT.md, Claude connector): an MCP server at /mcp
 * and the OAuth endpoints Claude uses to connect, all served from the web
 * app's own address (CloudFront sends these paths to the API), plus the
 * signed-in routes the web app uses to approve and manage connections.
 */

/** The address people see and Claude connects to; the web app's, where these paths are served. */
const origin = webOrigin;

const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `What's Next is the person's task and planning app. Its spaces are life Areas (like Health), projects, and Workspaces (a company or group with Projects in it, like a consultancy and its clients). Start with list_spaces, and open_space before working in one. You act as the person, with their role in each space, and your changes show up in the app right away, so only change what they asked for and say what you changed.

${FILING_GUIDE}`;

const oauthErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof OAuthError)) return next(error);
  res.status(error.statusCode).set("Cache-Control", "no-store").json({ error: error.code, error_description: error.message });
};

/** Discovery and the OAuth endpoints Claude calls itself; public, like the token endpoint of any OAuth server. */
export const oauthRouter = Router();
oauthRouter.use(express.urlencoded({ extended: false }));

const protectedResource = (_req: Request, res: Response) =>
  res.json({ resource: mcpResource(), authorization_servers: [origin()], bearer_methods_supported: ["header"], resource_name: "What's Next" });
oauthRouter.get("/.well-known/oauth-protected-resource", protectedResource);
oauthRouter.get("/.well-known/oauth-protected-resource/mcp", protectedResource);

oauthRouter.get("/.well-known/oauth-authorization-server", (_req, res) => {
  res.json({
    issuer: origin(),
    authorization_endpoint: `${origin()}/oauth/authorize`,
    token_endpoint: `${origin()}/oauth/token`,
    registration_endpoint: `${origin()}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  });
});

oauthRouter.post("/oauth/register", async (req, res) => {
  const client = await registerClient(bodyOf(req.body));
  res.status(201).json({
    client_id: client.clientId,
    client_name: client.clientName,
    redirect_uris: client.redirectUris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  });
});

// Checks the request, then hands it to the web app, where the person signs in and approves it.
oauthRouter.get("/oauth/authorize", async (req, res) => {
  const query = req.query as Record<string, string | undefined>;
  if (query.response_type !== "code") throw new OAuthError("invalid_request", "response_type must be code");
  await checkAuthorization({ clientId: query.client_id, redirectUri: query.redirect_uri, codeChallenge: query.code_challenge, codeChallengeMethod: query.code_challenge_method, resource: query.resource });
  const params = new URLSearchParams({ client_id: query.client_id!, redirect_uri: query.redirect_uri!, code_challenge: query.code_challenge!, ...(query.state ? { state: query.state } : {}) });
  res.redirect(302, `${origin()}/#connect?${params}`);
});

oauthRouter.post("/oauth/token", async (req, res) => {
  res.set("Cache-Control", "no-store").json(await exchange(bodyOf(req.body)));
});
oauthRouter.use(oauthErrors);

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

/** The MCP server, over Streamable HTTP: one JSON answer per request, no sessions. */
export function mcpRouter(app: Express): Router {
  const router = Router();

  router.post("/", async (req, res) => {
    const token = req.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    const caller = token ? await userOfAccessToken(token) : null;
    if (!caller) {
      res.status(401).set("WWW-Authenticate", `Bearer resource_metadata="${origin()}/.well-known/oauth-protected-resource"`).json({ error: "invalid_token" });
      return;
    }
    const message = bodyOf<JsonRpcRequest>(req.body);
    // Notifications (no id) and responses get no answer.
    if (message.id === undefined || !message.method) {
      res.status(202).send();
      return;
    }
    const answer = (result: unknown) => res.json({ jsonrpc: "2.0", id: message.id, result });
    const fail = (code: number, text: string) => res.json({ jsonrpc: "2.0", id: message.id, error: { code, message: text } });

    switch (message.method) {
      case "initialize": {
        const asked = message.params?.protocolVersion as string | undefined;
        answer({
          protocolVersion: asked && SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "whats-next", title: "What's Next", version: "1.0.0" },
          instructions: INSTRUCTIONS,
        });
        return;
      }
      case "ping":
        answer({});
        return;
      case "tools/list":
        answer({ tools: CONNECTOR_TOOLS });
        return;
      case "tools/call": {
        const name = message.params?.name;
        if (typeof name !== "string") return void fail(-32602, "params.name is required");
        const input = (message.params?.arguments ?? {}) as Record<string, unknown>;
        const result = await callTool({ app, userId: caller.userId }, name, input);
        audit("connector.tool", { userId: caller.userId, connectionId: caller.connectionId, tool: name, ok: !result.isError });
        answer(result);
        return;
      }
      default:
        fail(-32601, `Unknown method ${message.method}`);
    }
  });

  router.all("/", (_req, res) => {
    res.status(405).set("Allow", "POST").send();
  });
  return router;
}

/** The web app's side: approving a connection, and listing and removing them. People only. */
export const connectionsRouter = Router();
connectionsRouter.use(requireUserId, (req, _res, next) => {
  if (isDelegated(req)) throw forbidden();
  next();
});

connectionsRouter.get("/", async (req, res) => {
  res.json(await listConnections(req.userId));
});

// What the approve screen shows: the app's name and where it sends the person back.
connectionsRouter.get("/clients/:clientId", async (req, res) => {
  const client = await getClient(req.params.clientId);
  if (!client) throw notFound("App");
  res.json({ name: client.clientName });
});

connectionsRouter.post("/approve", async (req, res) => {
  const request = assertAuthorizationFields(bodyOf(req.body));
  const redirectTo = await approve(req.userId, request);
  await tellAboutConnection(req, (await getClient(request.clientId))?.clientName ?? "An app");
  res.json({ redirectTo });
});

/** Emails the person that an app was connected, so one they didn't make doesn't go unnoticed. */
async function tellAboutConnection(req: Request, appName: string): Promise<void> {
  const { email } = await callerAccount(req);
  if (!email) return;
  const page = `${origin()}/#connections`;
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  await sendEmail({
    to: email,
    subject: `${appName} was connected to your What's Next`,
    text: `${appName} can now use What's Next as you. If that wasn't you, disconnect it at ${page} and change your password.\n`,
    html: `<p><strong>${escape(appName)}</strong> can now use What's Next as you.</p><p>If that wasn't you, <a href="${escape(page)}">disconnect it</a> and change your password.</p>`,
  });
}

connectionsRouter.delete("/:connectionId", async (req, res) => {
  await revokeConnection(req.userId, req.params.connectionId);
  res.status(204).send();
});

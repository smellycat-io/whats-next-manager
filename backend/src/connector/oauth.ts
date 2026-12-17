import { createHash, randomBytes, randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { METADATA_SK } from "../db/keys";
import { HttpError, badRequest, notFound } from "../http/errors";
import { audit } from "../lib/audit";

/**
 * The OAuth 2.1 authorization server that lets someone connect their own
 * Claude to What's Next (AGENT.md, Claude connector). Clients register
 * themselves (RFC 7591), people approve them in the web app, and the
 * tokens are random strings kept only as hashes. Each approval is a
 * connection the person can see and revoke; revoking one ends its tokens.
 */

const CODE_SECONDS = 5 * 60;
export const ACCESS_SECONDS = 60 * 60;
const REFRESH_SECONDS = 30 * 24 * 60 * 60;
/** A registered app nobody approves is cleared after this. */
const UNUSED_CLIENT_SECONDS = 24 * 60 * 60;
/** Spent refresh tokens are kept this long after expiring, to catch a stolen one being replayed. */
const SPENT_KEPT_SECONDS = REFRESH_SECONDS;
const CONNECTION = "CONNECTION#";

/**
 * Only Claude's own return addresses (and an app on the person's machine,
 * like Claude Code) can connect, so nobody can register a look-alike app
 * that sends people's codes somewhere else.
 */
const CLAUDE_HOSTS = ["claude.ai", "claude.com"];
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** An OAuth error, answered as `{ error, error_description }` with its status. */
export class OAuthError extends HttpError {
  constructor(
    readonly code: "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type" | "invalid_client_metadata" | "invalid_redirect_uri",
    message: string,
  ) {
    super(code === "invalid_client" ? 401 : 400, message);
  }
}

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
/** DynamoDB's time to live (epoch seconds): the table deletes the item some time after. */
const ttlIn = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
const expired = (item: TableItem) => typeof item.expiresAt !== "string" || item.expiresAt <= new Date().toISOString();

/** Claude's https return addresses, or http on the person's own machine for local apps. */
function isAllowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string") return false;
  try {
    const url = new URL(uri);
    if (url.hash || url.username || url.password) return false;
    return (url.protocol === "https:" && CLAUDE_HOSTS.includes(url.hostname)) || (url.protocol === "http:" && LOOPBACK_HOSTS.includes(url.hostname));
  } catch {
    return false;
  }
}

export interface Client {
  clientId: string;
  clientName: string;
  redirectUris: string[];
}

export async function registerClient(body: { client_name?: unknown; redirect_uris?: unknown }): Promise<Client> {
  const redirectUris = body.redirect_uris;
  if (!Array.isArray(redirectUris) || redirectUris.length === 0 || redirectUris.length > 10 || !redirectUris.every(isAllowedRedirect)) {
    throw new OAuthError("invalid_redirect_uri", "Only Claude can connect: redirect_uris must be on claude.ai or claude.com, or http on localhost");
  }
  const clientName = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 100) : "An app";
  const client = { clientId: randomUUID(), clientName, redirectUris };
  await putItem({ pk: `OAUTH_CLIENT#${client.clientId}`, sk: METADATA_SK, type: "OAUTH_CLIENT", ...client, createdAt: new Date().toISOString(), ttl: ttlIn(UNUSED_CLIENT_SECONDS) });
  return client;
}

export async function getClient(clientId: unknown): Promise<Client | null> {
  if (typeof clientId !== "string" || !clientId) return null;
  const item = await getItem(`OAUTH_CLIENT#${clientId}`, METADATA_SK);
  return item ? { clientId, clientName: item.clientName as string, redirectUris: item.redirectUris as string[] } : null;
}

/** What an authorization request asks for; checked when it starts and again when it's approved. */
export interface AuthorizationRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state?: string;
}

/** The MCP endpoint's address, the only resource tokens are for (RFC 8707). */
export const mcpResource = () => `${webOrigin()}/mcp`;

/** The site's address, which every OAuth address is on; required outside tests. */
export function webOrigin(): string {
  const origin = process.env.WEB_ORIGIN;
  if (!origin) throw new Error("WEB_ORIGIN isn't set");
  return origin;
}

/** The client, if the request names a registered client and one of its own redirect addresses, for this server. */
export async function checkAuthorization(request: Partial<AuthorizationRequest> & { codeChallengeMethod?: string; resource?: string }): Promise<Client> {
  if (request.resource !== undefined && request.resource.replace(/\/$/, "") !== mcpResource()) throw new OAuthError("invalid_request", "resource must be this server's /mcp");
  const client = await getClient(request.clientId);
  if (!client || !request.redirectUri || !client.redirectUris.includes(request.redirectUri)) throw new OAuthError("invalid_client", "Unknown app or redirect address");
  if (!request.codeChallenge || (request.codeChallengeMethod ?? "S256") !== "S256") throw new OAuthError("invalid_request", "PKCE with S256 is required");
  return client;
}

/**
 * Approves a request for the signed-in person: makes the connection and a
 * one-time code, and answers the address to send them back to.
 */
export async function approve(userId: string, request: AuthorizationRequest): Promise<string> {
  const client = await checkAuthorization({ ...request, codeChallengeMethod: "S256" });
  const connectionId = randomUUID();
  const now = new Date().toISOString();
  await putItem({ pk: userPk(userId), sk: `${CONNECTION}${connectionId}`, type: "CONNECTION", clientId: client.clientId, clientName: client.clientName, createdAt: now, lastUsedAt: now });
  // An approved app is kept as long as its connections are.
  await updateItem(`OAUTH_CLIENT#${client.clientId}`, METADATA_SK, { ttl: null });
  audit("connection.approved", { userId, connectionId, client: client.clientName, redirectHost: new URL(request.redirectUri).host });
  const code = secret();
  await putItem({
    pk: `OAUTH_CODE#${hash(code)}`,
    sk: METADATA_SK,
    type: "OAUTH_CODE",
    clientId: client.clientId,
    redirectUri: request.redirectUri,
    codeChallenge: request.codeChallenge,
    userId,
    connectionId,
    expiresAt: later(CODE_SECONDS),
    ttl: ttlIn(CODE_SECONDS),
  });
  const back = new URL(request.redirectUri);
  back.searchParams.set("code", code);
  if (request.state) back.searchParams.set("state", request.state);
  return back.toString();
}

export interface Tokens {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
}

async function issueTokens(userId: string, connectionId: string, clientId: string): Promise<Tokens> {
  const access = secret();
  const refresh = secret();
  const owner = { userId, connectionId, clientId };
  await putItem({ pk: `OAUTH_TOKEN#${hash(access)}`, sk: METADATA_SK, type: "OAUTH_TOKEN", kind: "access", ...owner, expiresAt: later(ACCESS_SECONDS), ttl: ttlIn(ACCESS_SECONDS) });
  await putItem({
    pk: `OAUTH_TOKEN#${hash(refresh)}`,
    sk: METADATA_SK,
    type: "OAUTH_TOKEN",
    kind: "refresh",
    state: "live",
    ...owner,
    expiresAt: later(REFRESH_SECONDS),
    ttl: ttlIn(REFRESH_SECONDS + SPENT_KEPT_SECONDS),
  });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh };
}

const pkceMatches = (verifier: string, challenge: string) => createHash("sha256").update(verifier).digest("base64url") === challenge;

/** The token endpoint: a code for tokens, or a refresh token for new ones (the old one is spent). */
export async function exchange(body: Record<string, unknown>): Promise<Tokens> {
  const field = (name: string) => (typeof body[name] === "string" ? (body[name] as string) : undefined);
  const clientId = field("client_id");
  if (body.grant_type === "authorization_code") {
    const code = field("code");
    const verifier = field("code_verifier");
    if (!code || !verifier) throw new OAuthError("invalid_request", "code and code_verifier are required");
    const key = `OAUTH_CODE#${hash(code)}`;
    const item = await getItem(key, METADATA_SK);
    // Deleting first makes the code single-use even if two exchanges race.
    if (!item || !(await deleteItem(key, METADATA_SK)) || expired(item)) throw new OAuthError("invalid_grant", "The code is wrong or used up");
    if (item.clientId !== clientId || item.redirectUri !== field("redirect_uri") || !pkceMatches(verifier, item.codeChallenge as string)) {
      throw new OAuthError("invalid_grant", "The code doesn't match this request");
    }
    return issueTokens(item.userId as string, item.connectionId as string, item.clientId as string);
  }
  if (body.grant_type === "refresh_token") {
    const refresh = field("refresh_token");
    if (!refresh) throw new OAuthError("invalid_request", "refresh_token is required");
    const key = `OAUTH_TOKEN#${hash(refresh)}`;
    // Spending it is one conditional write, so two refreshes can't both win.
    const item = await updateItem(key, METADATA_SK, { state: "spent", spentAt: new Date().toISOString() }, { kind: "refresh", state: "live" });
    if (!item) {
      const spent = await getItem(key, METADATA_SK);
      // A spent refresh token used again means someone else has a copy: end the connection.
      if (spent?.state === "spent") {
        await deleteItem(userPk(spent.userId as string), `${CONNECTION}${spent.connectionId}`);
        audit("connection.revoked_on_reuse", { userId: spent.userId, connectionId: spent.connectionId });
      }
      throw new OAuthError("invalid_grant", "The refresh token is wrong or used up");
    }
    if (expired(item) || (clientId && item.clientId !== clientId)) throw new OAuthError("invalid_grant", "The refresh token is wrong or used up");
    if (!(await getItem(userPk(item.userId as string), `${CONNECTION}${item.connectionId}`))) throw new OAuthError("invalid_grant", "The connection was removed");
    return issueTokens(item.userId as string, item.connectionId as string, item.clientId as string);
  }
  throw new OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
}

/** Whose an access token is, while it's live and its connection stands; null otherwise. */
export async function userOfAccessToken(token: string): Promise<{ userId: string; connectionId: string } | null> {
  const item = await getItem(`OAUTH_TOKEN#${hash(token)}`, METADATA_SK);
  if (!item || item.kind !== "access" || expired(item)) return null;
  const userId = item.userId as string;
  const connectionSk = `${CONNECTION}${item.connectionId}`;
  const connection = await getItem(userPk(userId), connectionSk);
  if (!connection) return null;
  // Marked at most hourly, to keep a busy connection's writes down.
  if (typeof connection.lastUsedAt !== "string" || Date.now() - Date.parse(connection.lastUsedAt) > ACCESS_SECONDS * 1000) {
    await updateItem(userPk(userId), connectionSk, { lastUsedAt: new Date().toISOString() });
  }
  return { userId, connectionId: item.connectionId as string };
}

export interface Connection {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function listConnections(userId: string): Promise<Connection[]> {
  return (await queryByPk(userPk(userId), CONNECTION)).map((item) => ({
    id: item.sk.slice(CONNECTION.length),
    clientName: item.clientName as string,
    createdAt: item.createdAt as string,
    lastUsedAt: (item.lastUsedAt as string | undefined) ?? null,
  }));
}

/** Ends a connection; its tokens stop working at once, as each use checks the connection. */
export async function revokeConnection(userId: string, connectionId: string): Promise<void> {
  if (!(await deleteItem(userPk(userId), `${CONNECTION}${connectionId}`))) throw notFound("Connection");
  audit("connection.revoked", { userId, connectionId });
}

export function assertAuthorizationFields(body: Record<string, unknown>): AuthorizationRequest {
  const { clientId, redirectUri, codeChallenge, state } = body;
  if (typeof clientId !== "string" || typeof redirectUri !== "string" || typeof codeChallenge !== "string") throw badRequest("clientId, redirectUri and codeChallenge are required");
  return { clientId, redirectUri, codeChallenge, state: typeof state === "string" ? state : undefined };
}

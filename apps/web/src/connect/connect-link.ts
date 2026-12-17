import type { ConnectRequest } from "life-dashboard-shared-types";

// The API's /oauth/authorize sends a connecting app's request here, in the
// URL fragment, so it stays out of CloudFront's logs (AGENT.md, Claude connector).
const CONNECT_PREFIX = "#connect?";

/** The connection request an opened approve link carries, or null. */
export function connectRequestFromHash(hash: string): ConnectRequest | null {
  if (!hash.startsWith(CONNECT_PREFIX)) return null;
  const params = new URLSearchParams(hash.slice(CONNECT_PREFIX.length));
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const codeChallenge = params.get("code_challenge");
  if (!clientId || !redirectUri || !codeChallenge) return null;
  return { clientId, redirectUri, codeChallenge, state: params.get("state") ?? undefined };
}

/** Where to send the browser when the person says no: back to the app, as OAuth says. */
export function deniedRedirect({ redirectUri, state }: ConnectRequest): string {
  const back = new URL(redirectUri);
  back.searchParams.set("error", "access_denied");
  if (state) back.searchParams.set("state", state);
  return back.toString();
}

export const CONNECTIONS_HASH = "#connections";

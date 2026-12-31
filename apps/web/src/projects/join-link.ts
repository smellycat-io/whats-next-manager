// An invite link opens the app with its token in the URL fragment, like
// the set-password link, so the token never reaches CloudFront's logs.
const JOIN_PREFIX = "#join=";

/** The link to share for an invite token, on this app's own address. */
export function joinLinkFor(token: string, location: Pick<Location, "origin" | "pathname"> = window.location): string {
  return `${location.origin}${location.pathname}${JOIN_PREFIX}${encodeURIComponent(token)}`;
}

/** The invite token an opened join link carries, or null. */
export function joinTokenFromHash(hash: string): string | null {
  if (!hash.startsWith(JOIN_PREFIX)) return null;
  const token = decodeURIComponent(hash.slice(JOIN_PREFIX.length));
  return token || null;
}

/**
 * An invite opened while signed out is kept in this browser, so it still
 * lands after someone new signs up and confirms their account from the
 * emailed link, which opens a new tab (COLLABORATION.md, Signing up). It's
 * kept as long as that link works, and dropped once the join is done.
 */
const PENDING_JOIN_KEY = "pendingJoin";
export const PENDING_JOIN_MS = 24 * 60 * 60 * 1000;

type JoinStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function rememberJoinToken(token: string, store: JoinStore = localStorage, now = Date.now()): void {
  store.setItem(PENDING_JOIN_KEY, JSON.stringify({ token, savedAt: now }));
}

/** The invite opened in this browser in the last day and not joined yet, or null. */
export function pendingJoinToken(store: JoinStore = localStorage, now = Date.now()): string | null {
  try {
    const { token, savedAt } = JSON.parse(store.getItem(PENDING_JOIN_KEY) ?? "null") ?? {};
    if (typeof token === "string" && typeof savedAt === "number" && now - savedAt < PENDING_JOIN_MS) return token;
  } catch {
    // Something else under the key: treated as nothing pending.
  }
  forgetJoinToken(store);
  return null;
}

export function forgetJoinToken(store: JoinStore = localStorage): void {
  store.removeItem(PENDING_JOIN_KEY);
}

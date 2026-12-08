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

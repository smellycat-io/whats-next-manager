/** What a set-password link carries, from the backend's `passwordLink` (backend/src/auth/password-link.ts). */
export interface PasswordLink {
  email: string;
  code: string;
}

const LINK_PREFIX = "#set-password?";

/** The link's email and code if the page was opened from one, otherwise null. */
export function passwordLinkFromHash(hash: string): PasswordLink | null {
  if (!hash.startsWith(LINK_PREFIX)) return null;
  const params = new URLSearchParams(hash.slice(LINK_PREFIX.length));
  const email = params.get("email");
  const code = params.get("code");
  return email && code ? { email, code } : null;
}

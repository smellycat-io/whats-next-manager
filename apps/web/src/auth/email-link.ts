/** What an emailed link carries, from the backend's `emailLink` (backend/src/auth/email-links.ts). */
export interface EmailLink {
  email: string;
  code: string;
}

/** The screens an emailed link can open. */
export type EmailLinkPage = "set-password" | "verify";

/** The link's email and code if the page was opened from a link to this screen, otherwise null. */
export function emailLinkFromHash(hash: string, page: EmailLinkPage): EmailLink | null {
  const prefix = `#${page}?`;
  if (!hash.startsWith(prefix)) return null;
  const params = new URLSearchParams(hash.slice(prefix.length));
  const email = params.get("email");
  const code = params.get("code");
  return email && code ? { email, code } : null;
}

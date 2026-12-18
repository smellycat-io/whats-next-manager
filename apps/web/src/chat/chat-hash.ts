/** Team chat's addresses (CHAT.md): `#chat/<workspaceId>` for #general, `#chat/<workspaceId>/<chatId>` for a private chat. */
export interface ChatTarget {
  workspaceId: string;
  /** A private chat's id; null for #general. */
  chatId: string | null;
}

export function chatHash(workspaceId: string, chatId: string | null = null): string {
  return `#chat/${encodeURIComponent(workspaceId)}${chatId ? `/${encodeURIComponent(chatId)}` : ""}`;
}

export function chatTargetFromHash(hash: string): ChatTarget | undefined {
  const match = /^#chat\/([^/]+)(?:\/([^/]+))?$/.exec(hash);
  return match ? { workspaceId: decodeURIComponent(match[1]), chatId: match[2] ? decodeURIComponent(match[2]) : null } : undefined;
}

/** Told when the person reads a conversation, so unread counts refresh at once. */
export const CHAT_READ_EVENT = "chat-read";

import { Request, Router } from "express";
import type { ChatMessage } from "life-dashboard-shared-types";
import { setNotifyLevel } from "../lib/chat-notify-levels";
import { bodyOf } from "../http/request-body";
import { type Conversation, type Mentionable, deleteMessage, editMessage, listMessages, markRead, postMessage } from "../lib/conversations";

/** What the message routes need to know about the conversation a request names, once its access is checked. */
export interface ConversationAccess {
  conversation: Conversation;
  /** The people who can be @mentioned. */
  people: () => Promise<Mentionable[]>;
  /** Whether the caller may delete others' messages. */
  moderates: boolean;
  /** After a message is posted. */
  onPosted?: (message: ChatMessage) => Promise<void>;
}

/** Reading needs `read`; posting, editing and deleting need `post`. */
export type ConversationNeed = "read" | "post";

/**
 * The message routes shared by #general and private chats (CHAT.md):
 * messages to read and post, editing and deleting your own, and the read
 * mark. `resolve` checks the caller's access to the conversation.
 */
export function conversationMessagesRouter(resolve: (req: Request, need: ConversationNeed) => Promise<ConversationAccess>) {
  const router = Router({ mergeParams: true });

  router.get("/messages", async (req, res) => {
    const { conversation } = await resolve(req, "read");
    const query = req.query as { after?: string; before?: string };
    res.json(await listMessages(conversation, { after: query.after || undefined, before: query.before || undefined }));
  });

  router.post("/messages", async (req, res) => {
    const { conversation, people, onPosted } = await resolve(req, "post");
    const message = await postMessage(conversation, req.userId, bodyOf<{ text?: unknown }>(req.body).text, await people());
    await onPosted?.(message);
    res.status(201).json(message);
  });

  router.put("/messages/:messageId", async (req, res) => {
    const { conversation, people } = await resolve(req, "post");
    res.json(await editMessage(conversation, req.params.messageId as string, req.userId, bodyOf<{ text?: unknown }>(req.body).text, await people()));
  });

  router.delete("/messages/:messageId", async (req, res) => {
    const { conversation, moderates } = await resolve(req, "post");
    await deleteMessage(conversation, req.params.messageId as string, req.userId, moderates);
    res.status(204).end();
  });

  // How much of this chat notifies the caller: { level: "all" | "mentions" | "muted" }.
  router.put("/notify", async (req, res) => {
    const { conversation } = await resolve(req, "read");
    await setNotifyLevel(req.userId, conversation, bodyOf<{ level?: unknown }>(req.body).level);
    res.status(204).end();
  });

  router.put("/read", async (req, res) => {
    const { conversation } = await resolve(req, "read");
    await markRead(req.userId, conversation, bodyOf<{ readThrough?: unknown }>(req.body).readThrough);
    res.status(204).end();
  });

  return router;
}

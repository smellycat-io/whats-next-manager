import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import type { ChatMessage } from "life-dashboard-shared-types";
import { channelConversation, listChannels, markWaiting } from "../lib/channels";
import { asksManager, undoReport } from "../manager/listener";
import { invokeReplyFunction } from "../manager/reply-function";
import type { Mentionable } from "../lib/conversations";
import { listMembers } from "../lib/members";
import { can } from "../lib/project-roles";
import { workspaceScope } from "../lib/scopes";
import {
  addToPrivateChat,
  leavePrivateChat,
  listPrivateChats,
  privateChatFor,
  privateConversation,
  startPrivateChat,
  touchPrivateChat,
} from "../lib/private-chats";
import type { SpaceAccess } from "../lib/spaces";
import type { Need } from "../lib/project-roles";
import { conversationMessagesRouter } from "./conversation-messages";

/**
 * Team chat (CHAT.md): a Workspace's #general and the private chats
 * between its people. Only people use it: an agent acting for someone
 * reaches none of it.
 */

const workspacePeople = (workspaceId: string) => async (): Promise<Mentionable[]> =>
  (await listMembers(workspaceScope(workspaceId))).map(({ userId, email, displayName }) => ({ userId, email: email as string | null, displayName: displayName as string | null }));

/** The manager reads #general once it's quiet, and answers @manager at once (CHAT.md). */
async function heardInGeneral(workspaceId: string, message: ChatMessage): Promise<void> {
  await markWaiting(workspaceId, message.createdAt);
  if (asksManager(message.text) && process.env.MANAGER_REPLY_FUNCTION_NAME) await invokeReplyFunction({ kind: "chat_answer", workspaceId, messageId: message.id });
}

/** Under /workspaces/:workspaceId: its channels and the caller's private chats there. */
export function workspaceChatRouter(access: (req: Request, need: Need) => Promise<SpaceAccess>) {
  const router = Router({ mergeParams: true });

  router.get("/channels", async (req, res) => {
    const { space } = await access(req, "chat:view");
    res.json(await listChannels(space.id, req.userId));
  });

  router.use(
    "/channels/:channelId",
    conversationMessagesRouter(async (req, need) => {
      const { space, role } = await access(req, need === "read" ? "chat:view" : "chat:edit");
      return {
        conversation: channelConversation(space.id, req.params.channelId as string),
        people: workspacePeople(space.id),
        moderates: can(role, "settings", "edit"),
        onPosted: (message) => heardInGeneral(space.id, message),
      };
    }),
  );

  // Undoes everything one of the manager's reports did (CHAT.md): anyone who can post, for a day.
  router.post("/channels/general/messages/:messageId/undo", async (req, res) => {
    const { space } = await access(req, "chat:edit");
    res.json(await undoReport(space, req.params.messageId as string, req.userId));
  });

  // Anyone on the Workspace, viewers too, can talk privately.
  router.get("/private-chats", async (req, res) => {
    const { space } = await access(req, "settings:view");
    res.json(await listPrivateChats(space.id, req.userId));
  });

  router.post("/private-chats", async (req, res) => {
    const { space } = await access(req, "settings:view");
    res.status(201).json(await startPrivateChat(space.id, req.userId, bodyOf<{ userIds?: unknown }>(req.body).userIds));
  });

  return router;
}

/** /private-chats/:chatId: a private chat's messages and people, for those in it. */
export const privateChatsRouter = Router();
privateChatsRouter.use(requireUserId);
privateChatsRouter.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));

const chatOf = (req: Request) => privateChatFor(req.params.chatId as string, req.userId);

privateChatsRouter.use(
  "/:chatId",
  conversationMessagesRouter(async (req) => {
    const chat = await chatOf(req);
    const chatId = req.params.chatId as string;
    return {
      conversation: privateConversation(chatId),
      people: workspacePeople(chat.workspaceId as string),
      moderates: false,
      onPosted: (message) => touchPrivateChat(chatId, message.createdAt),
    };
  }),
);

privateChatsRouter.post("/:chatId/people", async (req, res) => {
  res.json(await addToPrivateChat(await chatOf(req), bodyOf<{ userId?: unknown }>(req.body).userId, req.userId));
});

privateChatsRouter.delete("/:chatId/people/me", async (req, res) => {
  await leavePrivateChat(await chatOf(req), req.userId);
  res.status(204).end();
});

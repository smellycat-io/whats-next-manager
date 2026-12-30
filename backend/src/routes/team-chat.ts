import { Request, Router } from "express";
import { requireUserId } from "../auth/current-user";
import { isDelegated } from "../auth/delegation";
import { badRequest, forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import type { ChatMessage } from "life-dashboard-shared-types";
import { channelConversation, listChannels } from "../lib/channels";
import { type ChatTarget, aiOn, conversationOf, markWaiting, setAi } from "../lib/chat-listening";
import { type Space, type SpaceAccess, spaceFrom } from "../lib/spaces";
import { asksManager } from "life-dashboard-task-rules";
import { decideReport, undoReport } from "../manager/listener";
import { choiceOf } from "../manager/approvals";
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
import type { Need } from "../lib/project-roles";
import { conversationMessagesRouter } from "./conversation-messages";

/**
 * Team chat (CHAT.md): a Workspace's #general and the private chats
 * between its people. Only people use it: an agent acting for someone
 * reaches none of it.
 */

const workspacePeople = (workspaceId: string) => async (): Promise<Mentionable[]> =>
  (await listMembers(workspaceScope(workspaceId))).map(({ userId, email, displayName }) => ({ userId, email: email as string | null, displayName: displayName as string | null }));

/**
 * After a message is posted (CHAT.md): its notifications go out in the
 * background, and with the AI switch on, the manager reads the
 * conversation once it's quiet and answers @manager at once.
 */
async function heard(target: ChatTarget, message: ChatMessage): Promise<void> {
  const background = Boolean(process.env.MANAGER_REPLY_FUNCTION_NAME);
  if (background) await invokeReplyFunction({ kind: "chat_notify", ...target, messageId: message.id });
  if (!(await aiOn(target))) return;
  await markWaiting(target, message.createdAt);
  if (asksManager(message.text) && background) await invokeReplyFunction({ kind: "chat_answer", ...target, messageId: message.id });
}

/** `{ on }` from a request body: the AI switch's new state. */
function switchFrom(body: unknown): boolean {
  const { on } = bodyOf<{ on?: unknown }>(body);
  if (typeof on !== "boolean") throw badRequest("on must be true or false");
  return on;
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
        onPosted: (message) => heard({ workspaceId: space.id }, message),
      };
    }),
  );

  // Undoes everything one of the manager's reports did (CHAT.md): anyone who can post, for a day.
  router.post("/channels/general/messages/:messageId/undo", async (req, res) => {
    const { space } = await access(req, "chat:edit");
    res.json(await undoReport(space, conversationOf({ workspaceId: space.id }), req.params.messageId as string, req.userId));
  });

  // Do it / Skip on a report's proposals (AI-MANAGER.md, Confirming changes): { index } or { all: true }; only the person it acted for.
  for (const [path, doIt] of [["approve", true], ["decline", false]] as const) {
    router.post(`/channels/general/messages/:messageId/${path}`, async (req, res) => {
      const { space } = await access(req, "chat:edit");
      res.json(await decideReport(space, conversationOf({ workspaceId: space.id }), req.params.messageId as string, req.userId, requiredChoice(req.body), doIt));
    });
  }

  // #general's AI switch: { on }. It changes the chat for everyone, so it's for those who run the Workspace.
  router.put("/channels/general/ai", async (req, res) => {
    const { space } = await access(req, "settings:edit");
    await setAi({ workspaceId: space.id }, switchFrom(req.body));
    res.status(204).end();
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
      onPosted: async (message) => {
        await touchPrivateChat(chatId, message.createdAt);
        await heard({ workspaceId: chat.workspaceId as string, chatId }, message);
      },
    };
  }),
);

/** The private chat a request names, as the manager's target and its Workspace. */
async function chatTarget(req: Request): Promise<{ target: ChatTarget; space: Space }> {
  const chat = await chatOf(req);
  const workspaceId = chat.workspaceId as string;
  return { target: { workspaceId, chatId: req.params.chatId as string }, space: spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null }) };
}

// A private chat's AI switch: { on }, for anyone in it. It starts off.
privateChatsRouter.put("/:chatId/ai", async (req, res) => {
  const { target } = await chatTarget(req);
  await setAi(target, switchFrom(req.body));
  res.status(204).end();
});

privateChatsRouter.post("/:chatId/messages/:messageId/undo", async (req, res) => {
  const { target, space } = await chatTarget(req);
  res.json(await undoReport(space, conversationOf(target), req.params.messageId as string, req.userId));
});

for (const [path, doIt] of [["approve", true], ["decline", false]] as const) {
  privateChatsRouter.post(`/:chatId/messages/:messageId/${path}`, async (req, res) => {
    const { target, space } = await chatTarget(req);
    res.json(await decideReport(space, conversationOf(target), req.params.messageId as string, req.userId, requiredChoice(req.body), doIt));
  });
}

privateChatsRouter.post("/:chatId/people", async (req, res) => {
  res.json(await addToPrivateChat(await chatOf(req), bodyOf<{ userId?: unknown }>(req.body).userId, req.userId));
});

privateChatsRouter.delete("/:chatId/people/me", async (req, res) => {
  await leavePrivateChat(await chatOf(req), req.userId);
  res.status(204).end();
});

function requiredChoice(body: unknown) {
  const choice = choiceOf(bodyOf<{ index?: unknown; all?: unknown }>(body));
  if (!choice) throw badRequest("Give index (one of the report's actions) or all: true");
  return choice;
}

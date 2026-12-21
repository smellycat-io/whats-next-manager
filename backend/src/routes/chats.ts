import { Request, Router } from "express";
import { isDelegated } from "../auth/delegation";
import { badRequest, forbidden } from "../http/errors";
import { bodyOf } from "../http/request-body";
import {
  type ChatPurpose,
  type Question,
  actionsOf,
  addQuestion,
  chatFor,
  chatMessage,
  chatMessages,
  deleteChat,
  listChats,
  markActionUndone,
  startChat,
  toChat,
  toMessage,
  updateChat,
} from "../lib/chats";
import { type Space, SpaceOf, refOf } from "../lib/spaces";
import { undoAction } from "../manager/actions";
import { approveAction, choiceOf, declineAction } from "../manager/approvals";
import { queueReply } from "../manager/queue";
import { managerSettings, setManagerEngine } from "../manager/settings";

/**
 * A space's chats with its AI manager (AI-MANAGER.md, Chats). Viewers read
 * public chats; members and owners ask, and undo what the manager did.
 */
export function chatsRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  // The manager spends money on the user's behalf, so agents acting for them don't get it.
  router.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));
  const chatId = (req: Request) => req.params.chatId as string;

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "manager:view");
    const deskId = typeof req.query.deskId === "string" && req.query.deskId ? req.query.deskId : null;
    res.json((await listChats(space, req.userId, deskId)).map((chat) => toChat(space, chat)));
  });

  // Starts a chat with its first question: { text?, attachmentIds?, deskId? } → { chat, messages }.
  router.post("/", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    res.status(201).json(await startManagerChat(space, req.userId, bodyOf<Question>(req.body)));
  });

  router.put("/:chatId", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    res.json(toChat(space, await updateChat(space, chatId(req), req.userId, bodyOf(req.body))));
  });

  router.delete("/:chatId", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    await deleteChat(space, chatId(req), req.userId);
    res.status(204).send();
  });

  router.get("/:chatId/messages", async (req, res) => {
    const { space } = await spaceOf(req, "manager:view");
    await chatFor(space, chatId(req), req.userId);
    res.json((await chatMessages(space, chatId(req))).map(toMessage));
  });

  // Asks a follow-up: { text?, attachmentIds? } → [question, reply]; the reply fills in as the manager writes it.
  router.post("/:chatId/messages", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    const settings = await managerSettings(space);
    const { question, reply } = await addQuestion(space, chatId(req), req.userId, bodyOf<Question>(req.body), settings.engine);
    await queueReply({ space: refOf(space), chatId: chatId(req), replySk: reply.sk }, reply.messageId as string, settings);
    res.status(201).json([toMessage(question), toMessage(reply)]);
  });

  // Undoes one of a reply's actions: { index } → the reply, with it marked undone.
  router.post("/:chatId/messages/:messageId/undo", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    const message = await chatMessage(space, chatId(req), req.params.messageId as string, req.userId);
    const { index } = bodyOf<{ index?: unknown }>(req.body);
    const action = typeof index === "number" ? actionsOf(message)[index] : undefined;
    if (!action) throw badRequest("index must name one of the message's actions");
    await undoAction(space, action, req.userId);
    res.json(toMessage(await markActionUndone(message, index as number)));
  });

  // Confirming the manager's proposed changes (AI-MANAGER.md, Confirming changes): { index } or { all: true } → the reply. Only the person who asked.
  router.post("/:chatId/messages/:messageId/approve", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    const message = await chatMessage(space, chatId(req), req.params.messageId as string, req.userId);
    const choice = choiceOf(bodyOf(req.body));
    if (!choice) throw badRequest("Give index (one of the message's actions) or all: true");
    res.json(toMessage(await approveAction(space, message, choice, req.userId)));
  });

  router.post("/:chatId/messages/:messageId/decline", async (req, res) => {
    const { space } = await spaceOf(req, "manager:edit");
    const message = await chatMessage(space, chatId(req), req.params.messageId as string, req.userId);
    const choice = choiceOf(bodyOf(req.body));
    if (!choice) throw badRequest("Give index (one of the message's actions) or all: true");
    res.json(toMessage(await declineAction(message, choice, req.userId)));
  });

  return router;
}

/** Starts a chat and queues its reply for the space's model: the chat and its first two messages, as the apps see them. */
export async function startManagerChat(space: Space, userId: string, question: Question, purpose?: ChatPurpose) {
  const settings = await managerSettings(space);
  const { chat, question: asked, reply } = await startChat(space, userId, question, settings.engine, purpose);
  await queueReply({ space: refOf(space), chatId: space.chats.idOf(chat), replySk: reply.sk }, reply.messageId as string, settings);
  return { chat: toChat(space, chat), messages: [toMessage(asked), toMessage(reply)] };
}

/** A space's manager settings: everyone on it sees them; owners change them. */
export function managerSettingsRouter(spaceOf: SpaceOf): Router {
  const router = Router({ mergeParams: true });
  router.use((req, _res, next) => next(isDelegated(req) ? forbidden() : undefined));

  router.get("/", async (req, res) => {
    const { space } = await spaceOf(req, "manager:view");
    res.json(await managerSettings(space));
  });

  // { engine: "ollama" | "claude" }
  router.put("/", async (req, res) => {
    const { space } = await spaceOf(req, "settings:edit");
    res.json(await setManagerEngine(space, bodyOf<{ engine?: unknown }>(req.body).engine, req.userId));
  });

  return router;
}

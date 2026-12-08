import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { badRequest, conflict, notFound, tooManyRequests } from "../http/errors";
import type { Space } from "./spaces";

/**
 * Conversations with a space's AI manager (AI-MANAGER.md, Chats). A chat
 * sits in its space's partition; its messages sit beside it under
 * CHAT_MESSAGE#<chatId>#<time>#<messageId>, so they sort by time. Chat ids
 * are unique, so messages keep their keys when a chat moves partitions.
 */

export type ChatVisibility = "public" | "private";
/** A manager reply's progress: queued for the model, being written, done, or failed. */
export type ReplyState = "queued" | "working" | "done" | "failed";

/** How many manager replies one person can ask for in a UTC day (AGENT.md, Rate limiting). */
export const MANAGER_DAILY_REPLIES = 50;
/** A reply still unfinished after this long has failed (the reply function ran out of time). */
const REPLY_GIVES_UP_MS = 5 * 60 * 1000;
const TITLE_MAX = 60;
const MESSAGE_MAX_CHARS = 20_000;

/** A change the manager suggests, carried out only once someone on the space confirms it. */
export interface Proposal {
  kind: "task" | "note";
  /** For a task: name, description?, deadline?, importance?, assigneeEmail?, projectId?. For a note: name, body, folderId?. */
  fields: Record<string, unknown>;
  status: "proposed" | "done";
  /** The task or note made from it, and who confirmed it. */
  resultId?: string;
  confirmedBy?: string;
}

function messagePrefix(chatId: string): string {
  return `CHAT_MESSAGE#${chatId}#`;
}

export function toChat(space: Space, item: TableItem) {
  return {
    id: space.chats.idOf(item),
    title: item.title as string,
    startedBy: item.startedBy as string,
    visibility: item.visibility as ChatVisibility,
    createdAt: item.createdAt as string,
    lastMessageAt: item.lastMessageAt as string,
  };
}

export function toMessage(item: TableItem) {
  const unfinished = item.replyState === "queued" || item.replyState === "working";
  const givenUp = unfinished && Date.now() - Date.parse(item.createdAt as string) > REPLY_GIVES_UP_MS;
  return {
    id: item.messageId as string,
    role: item.role as "user" | "manager",
    sentBy: (item.sentBy as string | undefined) ?? null,
    text: givenUp ? "The manager ran out of time on this one. Try asking again." : (item.text as string),
    model: (item.model as string | undefined) ?? null,
    replyState: givenUp ? "failed" : ((item.replyState as ReplyState | undefined) ?? null),
    proposals: (item.proposals as Proposal[] | undefined) ?? [],
    createdAt: item.createdAt as string,
  };
}

/** The chats the user can see: every public one, and their own private ones. */
export async function listChats(space: Space, userId: string): Promise<TableItem[]> {
  const chats = await queryByPk(space.pk, space.chats.prefix);
  return chats.filter((chat) => chat.visibility === "public" || chat.startedBy === userId).sort((a, b) => (b.lastMessageAt as string).localeCompare(a.lastMessageAt as string));
}

/** A chat the user can see; someone else's private chat is not found. */
export async function chatFor(space: Space, chatId: string, userId: string): Promise<TableItem> {
  const chat = await getItem(space.pk, space.chats.for(chatId));
  if (!chat || (chat.visibility === "private" && chat.startedBy !== userId)) throw notFound("Chat");
  return chat;
}

export async function chatMessages(space: Space, chatId: string): Promise<TableItem[]> {
  return queryByPk(space.pk, messagePrefix(chatId));
}

function textFrom(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw badRequest("text is required");
  if (text.length > MESSAGE_MAX_CHARS) throw badRequest(`A message can be up to ${MESSAGE_MAX_CHARS.toLocaleString("en-US")} characters`);
  return text;
}

/** Counts a manager reply against the user's daily cap, refusing it once the cap is reached. */
async function countReply(userId: string): Promise<void> {
  const sk = `MANAGER_USAGE#${new Date().toISOString().slice(0, 10)}`;
  const usage = await getItem(userPk(userId), sk);
  const replies = (usage?.replies as number | undefined) ?? 0;
  if (replies >= MANAGER_DAILY_REPLIES) throw tooManyRequests(`That's today's ${MANAGER_DAILY_REPLIES} manager replies; more tomorrow`);
  await putItem({ pk: userPk(userId), sk, type: "MANAGER_USAGE", replies: replies + 1 });
}

/** Writes a message into a chat at `at`, which orders it. */
async function putMessage(space: Space, chatId: string, at: number, fields: Record<string, unknown>): Promise<TableItem> {
  const createdAt = new Date(at).toISOString();
  const messageId = randomUUID();
  const item: TableItem = { pk: space.pk, sk: `${messagePrefix(chatId)}${createdAt}#${messageId}`, type: "MANAGER_MESSAGE", chatId, messageId, createdAt, ...fields };
  await putItem(item);
  return item;
}

/**
 * Adds the user's message and an unfinished manager reply after it, for
 * the model to write (manager/reply.ts). One reply at a time per chat.
 */
async function ask(space: Space, chatId: string, userId: string, text: string, model: string) {
  const earlier = await chatMessages(space, chatId);
  const last = earlier.at(-1);
  const state = last ? toMessage(last).replyState : null;
  if (state === "queued" || state === "working") throw conflict("The manager is still answering");
  await countReply(userId);
  // Each message a millisecond on from the last at least, so they sort in the order they were sent.
  const at = Math.max(Date.now(), last ? Date.parse(last.createdAt as string) + 1 : 0);
  const question = await putMessage(space, chatId, at, { role: "user", sentBy: userId, text });
  const reply = await putMessage(space, chatId, at + 1, { role: "manager", text: "", model, replyState: "queued" });
  await updateItem(space.pk, space.chats.for(chatId), { lastMessageAt: reply.createdAt });
  return { question, reply };
}

/** Starts a chat with its first question; public on a shared space, private on a personal one. */
export async function startChat(space: Space, userId: string, rawText: unknown, model: string) {
  const text = textFrom(rawText);
  const now = new Date().toISOString();
  const chat: TableItem = {
    pk: space.pk,
    sk: space.chats.for(randomUUID()),
    type: "MANAGER_CHAT",
    title: text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1).trimEnd()}…` : text,
    startedBy: userId,
    visibility: space.ownerId ? "private" : "public",
    createdAt: now,
    lastMessageAt: now,
  };
  await putItem(chat);
  const asked = await ask(space, space.chats.idOf(chat), userId, text, model);
  return { chat, ...asked };
}

export async function addQuestion(space: Space, chatId: string, userId: string, rawText: unknown, model: string) {
  await chatFor(space, chatId, userId);
  return ask(space, chatId, userId, textFrom(rawText), model);
}

/** Renames a chat or switches it between public and private; its starter's to change. */
export async function updateChat(space: Space, chatId: string, userId: string, fields: { title?: unknown; visibility?: unknown }): Promise<TableItem> {
  const chat = await chatFor(space, chatId, userId);
  if (chat.startedBy !== userId) throw conflict("Only whoever started a chat can change it");
  const updates: Record<string, unknown> = {};
  if (fields.title !== undefined) {
    const title = typeof fields.title === "string" ? fields.title.trim() : "";
    if (!title) throw badRequest("title can't be blank");
    updates.title = title.slice(0, TITLE_MAX);
  }
  if (fields.visibility !== undefined) {
    if (fields.visibility !== "public" && fields.visibility !== "private") throw badRequest("visibility must be public or private");
    if (space.ownerId) throw badRequest("Chats in a personal space are always private");
    updates.visibility = fields.visibility;
  }
  return (await updateItem(space.pk, chat.sk, updates))!;
}

export async function deleteChat(space: Space, chatId: string, userId: string): Promise<void> {
  const chat = await chatFor(space, chatId, userId);
  if (chat.startedBy !== userId) throw conflict("Only whoever started a chat can delete it");
  const messages = await chatMessages(space, chatId);
  await Promise.all([...messages, chat].map((item) => deleteItem(item.pk, item.sk)));
}

/** A space's chats and all their messages. */
async function chatsAndMessages(space: Space): Promise<{ chats: TableItem[]; messages: TableItem[] }> {
  const chats = await queryByPk(space.pk, space.chats.prefix);
  const messages = (await Promise.all(chats.map((chat) => chatMessages(space, space.chats.idOf(chat))))).flat();
  return { chats, messages };
}

export async function deleteChats(space: Space): Promise<void> {
  const { chats, messages } = await chatsAndMessages(space);
  await Promise.all([...messages, ...chats].map((item) => deleteItem(item.pk, item.sk)));
}

/**
 * Moves a space's chats to another partition. Private chats stay private
 * when a project is shared; back in a personal space, every chat is private.
 */
export async function moveChats(from: Space, to: Space): Promise<void> {
  const { chats, messages } = await chatsAndMessages(from);
  await Promise.all([
    ...chats.map((chat) => putItem({ ...chat, pk: to.pk, sk: to.chats.for(from.chats.idOf(chat)), visibility: to.ownerId ? "private" : chat.visibility })),
    ...messages.map((message) => putItem({ ...message, pk: to.pk })),
  ]);
  await Promise.all([...messages, ...chats].map((item) => deleteItem(item.pk, item.sk)));
}

/** A message in a chat the user can see, by its id. */
export async function chatMessage(space: Space, chatId: string, messageId: string, userId: string): Promise<TableItem> {
  await chatFor(space, chatId, userId);
  const message = (await chatMessages(space, chatId)).find((item) => item.messageId === messageId);
  if (!message) throw notFound("Message");
  return message;
}

/** Marks one of a reply's proposals carried out. */
export async function markProposalDone(message: TableItem, index: number, resultId: string, confirmedBy: string): Promise<TableItem> {
  const proposals = (message.proposals as Proposal[]).map((proposal, at) => (at === index ? { ...proposal, status: "done" as const, resultId, confirmedBy } : proposal));
  return (await updateItem(message.pk, message.sk, { proposals }))!;
}

import { randomUUID } from "crypto";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk } from "../db/client";
import { badRequest, conflict, notFound, tooManyRequests } from "../http/errors";
import { callerDay } from "../http/local-day";
import { jobsAsked } from "../manager/model";
import type { ManagerEngine } from "../manager/settings";
import { checkJobsLeft } from "./ai-jobs";
import { hasOwnKey } from "./own-key";
import type { ManagerAction, ManagerAttachment } from "life-dashboard-shared-types";
import { seenDesk, seesDesk } from "./desk-access";
import { driveItems } from "./drive";
import type { Space } from "./spaces";
import { idListOf } from "../http/request-body";

/**
 * Conversations with a space's AI manager (AI-MANAGER.md, Chats). A chat
 * sits in its space's partition; its messages sit beside it under
 * CHAT_MESSAGE#<chatId>#<time>#<messageId>, so they sort by time. Chat ids
 * are unique, so messages keep their keys when a chat moves partitions.
 */

export type ChatVisibility = "public" | "private";
/** A chat started for one job rather than a question: a desk's gap check (DESKS.md). */
export type ChatPurpose = "gaps";
/** A manager reply's progress: queued for the model, being written, done, or failed. */
export type ReplyState = "queued" | "working" | "done" | "failed";

/** How many Claude replies one person can ask for in a UTC day (AGENT.md, Rate limiting); Ollama's are free. */
export const MANAGER_DAILY_REPLIES = 50;
/** A Claude reply not started after this long has failed (the reply function never ran). */
const CLAUDE_START_GIVES_UP_MS = 5 * 60 * 1000;
/** A reply being written with no sign of life for this long has failed (the function or the Mac stopped). */
const WORKING_GIVES_UP_MS = 10 * 60 * 1000;
const TITLE_MAX = 60;
const MESSAGE_MAX_CHARS = 20_000;
/** Documents one question can attach. */
const MAX_ATTACHMENTS = 20;

/**
 * Something the manager did, as stored on its reply (ManagerAction, plus
 * what Undo needs). Kept under the message's `actions`; replies from before
 * the manager made changes itself keep their unconfirmed `proposals`.
 */
/** A stored action as the apps see it: without what Undo needs, and with whether it can be undone or approved. */
export function shownAction({ previous: _previous, tool, plannedId: _plannedId, ...action }: StoredAction): ManagerAction {
  return { ...action, undoable: action.status === "done" && action.kind !== "tracker_import", approvable: action.status === "proposed" && tool !== undefined };
}

export interface StoredAction extends Omit<ManagerAction, "undoable" | "approvable"> {
  /** A tracker row's cells before the manager changed them; a moved document's folder before (parentId, "" for the top). */
  previous?: Record<string, string>;
  /** A change Home's manager proposed: the tool call to run once the person approves it (HOME.md). */
  tool?: { name: string; input: Record<string, unknown> };
  /** The id a proposed Area, project or Workspace will get, so later proposals can file into it. */
  plannedId?: string;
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
    deskId: (item.deskId as string | undefined) ?? null,
    createdAt: item.createdAt as string,
    lastMessageAt: item.lastMessageAt as string,
  };
}

/**
 * Whether an unfinished reply has been given up on. An Ollama reply waits
 * as long as it takes the Mac to come on; once one is being written, either
 * engine must keep showing signs of life.
 */
function givenUp(item: TableItem): boolean {
  const since = (time: unknown) => Date.now() - Date.parse(time as string);
  if (item.replyState === "working") return since(item.heartbeatAt ?? item.createdAt) > WORKING_GIVES_UP_MS;
  return item.replyState === "queued" && item.engine === "claude" && since(item.createdAt) > CLAUDE_START_GIVES_UP_MS;
}

/** A reply's actions; an old reply's unconfirmed proposals show as proposed. */
export function actionsOf(item: TableItem): StoredAction[] {
  return (item.actions as StoredAction[] | undefined) ?? (item.proposals as StoredAction[] | undefined) ?? [];
}

export function toMessage(item: TableItem) {
  const failed = givenUp(item);
  return {
    id: item.messageId as string,
    role: item.role as "user" | "manager",
    sentBy: (item.sentBy as string | undefined) ?? null,
    askedBy: (item.askedBy as string | undefined) ?? null,
    text: failed ? "The manager ran out of time on this one. Try asking again." : (item.text as string),
    engine: (item.engine as ManagerEngine | undefined) ?? null,
    model: (item.model as string | undefined) ?? null,
    replyState: failed ? "failed" : ((item.replyState as ReplyState | undefined) ?? null),
    attachments: (item.attachments as ManagerAttachment[] | undefined) ?? [],
    jobsUsed: (item.jobsUsed as number | undefined) ?? null,
    actions: actionsOf(item).map(shownAction),
    createdAt: item.createdAt as string,
  };
}

/**
 * The chats the user can see: every public one, and their own private ones.
 * A desk's chats list only on that desk (DESKS.md); the space's own, with no
 * desk, everywhere else.
 */
export async function listChats(space: Space, userId: string, deskId: string | null = null): Promise<TableItem[]> {
  if (deskId) await seenDesk(space, userId, deskId);
  const chats = await queryByPk(space.pk, space.chats.prefix);
  return chats.filter((chat) => (chat.visibility === "public" || chat.startedBy === userId) && ((chat.deskId as string | undefined) ?? null) === deskId).sort((a, b) => (b.lastMessageAt as string).localeCompare(a.lastMessageAt as string));
}

/** A chat the user can see; someone else's private chat, or one on a desk they aren't on, is not found. */
export async function chatFor(space: Space, chatId: string, userId: string): Promise<TableItem> {
  const chat = await getItem(space.pk, space.chats.for(chatId));
  if (!chat || (chat.visibility === "private" && chat.startedBy !== userId)) throw notFound("Chat");
  if (chat.deskId && !(await seesDesk(space, userId, chat.deskId as string))) throw notFound("Chat");
  return chat;
}

export async function chatMessages(space: Space, chatId: string): Promise<TableItem[]> {
  return queryByPk(space.pk, messagePrefix(chatId));
}

/** What someone asks: text, documents from the space's Documents, or both. */
export interface Question {
  text?: unknown;
  attachmentIds?: unknown;
  /** Starts a desk's chat (DESKS.md). */
  deskId?: unknown;
}

function textFrom(value: unknown, required = true): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text && required) throw badRequest("text is required");
  if (text.length > MESSAGE_MAX_CHARS) throw badRequest(`A message can be up to ${MESSAGE_MAX_CHARS.toLocaleString("en-US")} characters`);
  return text;
}

/** Counts a Claude reply against the user's daily cap, refusing it once the cap is reached; task comments' @manager answers count too. */
export async function countReply(userId: string): Promise<void> {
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
/** The attached documents, which must be in the space's Documents. */
async function attachmentsFrom(space: Space, value: unknown): Promise<ManagerAttachment[]> {
  if (value === undefined) return [];
  const ids = idListOf(value, `attachmentIds must be a list of up to ${MAX_ATTACHMENTS} document ids`, { max: MAX_ATTACHMENTS });
  const items = new Map((await driveItems(space.drive)).map((item) => [space.drive.items.idOf(item), item]));
  return ids.map((id) => {
    const item = items.get(id);
    if (!item || item.kind === "folder") throw badRequest("Attach notes and files from this space's Documents");
    return { id, name: item.name as string };
  });
}

/** A question's text and attachments; it needs one or the other. */
async function questionFrom(space: Space, question: Question): Promise<{ text: string; attachments: ManagerAttachment[] }> {
  const attachments = await attachmentsFrom(space, question.attachmentIds);
  return { text: textFrom(question.text, attachments.length === 0), attachments };
}

async function ask(space: Space, chatId: string, userId: string, { text, attachments }: { text: string; attachments: ManagerAttachment[] }, engine: ManagerEngine, purpose?: ChatPurpose) {
  const earlier = await chatMessages(space, chatId);
  const last = earlier.at(-1);
  const state = last ? toMessage(last).replyState : null;
  if (state === "queued" || state === "working") throw conflict("The manager is still answering");
  // The asker's own key pays for their Claude replies, uncounted (PRICING.md); never the space owner's.
  const onOwnKey = engine === "claude" && (await hasOwnKey(userId));
  if (engine === "claude" && !onOwnKey) {
    await checkJobsLeft(userId, jobsAsked({ text, attachments, purpose }));
    await countReply(userId);
  }
  // Each message a millisecond on from the last at least, so they sort in the order they were sent.
  const at = Math.max(Date.now(), last ? Date.parse(last.createdAt as string) + 1 : 0);
  const question = await putMessage(space, chatId, at, { role: "user", sentBy: userId, text, attachments, day: callerDay(), ...(purpose && { purpose }) });
  const reply = await putMessage(space, chatId, at + 1, { role: "manager", text: "", engine, replyState: "queued", askedBy: userId, ...(onOwnKey && { paidBy: "own-key" }) });
  await updateItem(space.pk, space.chats.for(chatId), { lastMessageAt: reply.createdAt });
  return { question, reply };
}

/** Starts a chat with its first question, with a desk's manager when given one; public on a shared space, private on a personal one. */
export async function startChat(space: Space, userId: string, raw: Question, engine: ManagerEngine, purpose?: ChatPurpose) {
  const question = await questionFrom(space, raw);
  if (raw.deskId !== undefined && typeof raw.deskId !== "string") throw badRequest("deskId must be a desk's id");
  if (raw.deskId) await seenDesk(space, userId, raw.deskId);
  const text = question.text || `Attached ${question.attachments.map((attachment) => attachment.name).join(", ")}`;
  const now = new Date().toISOString();
  const chat: TableItem = {
    pk: space.pk,
    sk: space.chats.for(randomUUID()),
    type: "MANAGER_CHAT",
    title: text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1).trimEnd()}…` : text,
    startedBy: userId,
    visibility: space.ownerId ? "private" : "public",
    ...(raw.deskId ? { deskId: raw.deskId } : {}),
    ...(purpose && { purpose }),
    createdAt: now,
    lastMessageAt: now,
  };
  await putItem(chat);
  const asked = await ask(space, space.chats.idOf(chat), userId, question, engine, purpose);
  return { chat, ...asked };
}

export async function addQuestion(space: Space, chatId: string, userId: string, raw: Question, engine: ManagerEngine) {
  await chatFor(space, chatId, userId);
  return ask(space, chatId, userId, await questionFrom(space, raw), engine);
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

/** Puts a reply's actions back, after some were approved or declined. */
export async function setActions(message: TableItem, actions: StoredAction[]): Promise<TableItem> {
  return (await updateItem(message.pk, message.sk, { actions }))!;
}

/** Marks one of a reply's actions undone. */
export async function markActionUndone(message: TableItem, index: number): Promise<TableItem> {
  const actions = actionsOf(message).map((action, at) => (at === index ? { ...action, status: "undone" as const } : action));
  return (await updateItem(message.pk, message.sk, { actions }))!;
}

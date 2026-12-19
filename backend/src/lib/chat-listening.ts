import { CHAT_MANAGER_ID } from "life-dashboard-shared-types";
import { deleteItem, getItem, putItem, queryByPk, updateItem, workspacePk } from "../db/client";
import { METADATA_SK } from "../db/keys";
import { GENERAL, channelAiOn, channelConversation, channelSk, ensureChannel } from "./channels";
import { type Conversation, postManagerMessage } from "./conversations";
import { privateAiOn, privateConversation } from "./private-chats";

/**
 * Where the AI manager listens in team chat, and whether it's there
 * (CHAT.md, The AI switch): every conversation has an AI switch, on for
 * #general and off for a private chat until someone in it turns it on.
 * While it's on, the manager reads the conversation after a lull and
 * answers @manager, and the apps say the chat isn't private.
 */

/** A Workspace's #general (no chatId) or one of its private chats. */
export interface ChatTarget {
  workspaceId: string;
  chatId?: string;
}

/** How long a conversation has to be quiet before the manager reads it. */
export const LULL_MS = 2 * 60 * 1000;

export const AI_JOINED = "AI has joined the chat. Your chats aren't private: the manager reads this conversation, can add Projects, tasks and notes from it, and answers @manager.";
export const AI_LEFT = "AI has left the chat. The manager no longer reads it.";

export function conversationOf(target: ChatTarget): Conversation {
  return target.chatId ? privateConversation(target.chatId) : channelConversation(target.workspaceId, GENERAL);
}

/** The item that holds a conversation's AI switch and how far the manager has read. */
const stateKey = (target: ChatTarget) => (target.chatId ? { pk: `PRIVATE_CHAT#${target.chatId}`, sk: METADATA_SK } : { pk: workspacePk(target.workspaceId), sk: channelSk(GENERAL) });

export async function aiOn(target: ChatTarget): Promise<boolean> {
  const { pk, sk } = stateKey(target);
  const item = await getItem(pk, sk);
  return target.chatId ? privateAiOn(item) : channelAiOn(item);
}

/** Turns the AI on or off and says so in the conversation; nothing happens if it's already that way. */
export async function setAi(target: ChatTarget, on: boolean): Promise<void> {
  if ((await aiOn(target)) === on) return;
  if (!target.chatId) await ensureChannel(target.workspaceId, GENERAL);
  const { pk, sk } = stateKey(target);
  await updateItem(pk, sk, { aiOn: on });
  const notice = await postManagerMessage(conversationOf(target), on ? AI_JOINED : AI_LEFT);
  // It reads only what's said from now on.
  await setListenedThrough(target, notice.id);
  if (!on) await forgetWaiting(target);
}

/** The last message the manager has read in a conversation, if any. */
export async function listenedThrough(target: ChatTarget): Promise<string | undefined> {
  const { pk, sk } = stateKey(target);
  return (await getItem(pk, sk))?.listenedThrough as string | undefined;
}

export async function setListenedThrough(target: ChatTarget, messageId: string): Promise<void> {
  if (!target.chatId) await ensureChannel(target.workspaceId, GENERAL);
  const { pk, sk } = stateKey(target);
  await updateItem(pk, sk, { listenedThrough: messageId });
}

// ---- Waiting for a lull ----

/** Conversations with messages the manager hasn't read, one item each, so the sweep finds them in one query. */
const WAITING_PK = "CHAT_WAITING";
const waitingSk = (target: ChatTarget) => `CONVERSATION#${target.workspaceId}#${target.chatId ?? GENERAL}`;

/** A person posted at `at`: the manager reads the conversation once it's been quiet for a while. */
export async function markWaiting(target: ChatTarget, at: string): Promise<void> {
  await putItem({ pk: WAITING_PK, sk: waitingSk(target), type: "CHAT_WAITING", workspaceId: target.workspaceId, chatId: target.chatId ?? null, lastMessageAt: at });
}

/** The conversations quiet since `now - LULL_MS`; each is taken off the list. */
export async function takeQuietConversations(now: Date): Promise<ChatTarget[]> {
  const quietSince = new Date(now.getTime() - LULL_MS).toISOString();
  const quiet = (await queryByPk(WAITING_PK)).filter((item) => (item.lastMessageAt as string) <= quietSince);
  await Promise.all(quiet.map((item) => deleteItem(WAITING_PK, item.sk)));
  return quiet.map((item) => ({ workspaceId: item.workspaceId as string, ...(item.chatId ? { chatId: item.chatId as string } : {}) }));
}

export async function forgetWaiting(target: ChatTarget): Promise<void> {
  await deleteItem(WAITING_PK, waitingSk(target));
}

/** When a Workspace goes, so does every waiting mark for its conversations. */
export async function forgetWorkspaceWaiting(workspaceId: string): Promise<void> {
  const waiting = (await queryByPk(WAITING_PK)).filter((item) => item.workspaceId === workspaceId);
  await Promise.all(waiting.map((item) => deleteItem(WAITING_PK, item.sk)));
}

/** Whether a message is the manager's own. */
export const fromManager = (sentBy: string) => sentBy === CHAT_MANAGER_ID;

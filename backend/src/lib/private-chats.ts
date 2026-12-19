import { randomUUID } from "crypto";
import type { PrivateChat } from "life-dashboard-shared-types";
import { TableItem, deleteItem, getItem, putItem, queryByPk, updateItem, userPk, workspacePk } from "../db/client";
import { METADATA_SK } from "../db/keys";
import { badRequest, notFound } from "../http/errors";
import { type Conversation, forgetRead, unreadFor } from "./conversations";
import { forgetNotifyLevel, notifyLevel } from "./chat-notify-levels";
import { directRole } from "./project-roles";
import { workspaceScope } from "./scopes";

/**
 * Private chats between people on a Workspace (CHAT.md). Each has its own
 * partition, PRIVATE_CHAT#<id>, so everyone in it reads the same messages;
 * each person keeps a link to it in theirs, to list their chats, and the
 * Workspace keeps one too, so deleting the Workspace finds them. The AI
 * manager reads one only while someone in it has its AI switch on
 * (chat-listening.ts).
 */

const LINK_PREFIX = "PRIVATE_CHAT#";
const chatPk = (chatId: string) => `PRIVATE_CHAT#${chatId}`;
const linkSk = (chatId: string) => `${LINK_PREFIX}${chatId}`;

export function privateConversation(chatId: string): Conversation {
  return { id: chatId, pk: chatPk(chatId), prefix: "MESSAGE#" };
}

const memberIdsOf = (metadata: TableItem) => metadata.memberIds as string[];

/** A private chat's AI switch (CHAT.md): off until someone in it turns it on. */
export function privateAiOn(metadata: TableItem | undefined): boolean {
  return metadata?.aiOn === true;
}
const idOf = (metadata: TableItem) => metadata.pk.slice("PRIVATE_CHAT#".length);

async function toPrivateChat(metadata: TableItem, userId: string): Promise<PrivateChat> {
  const chatId = idOf(metadata);
  return {
    id: chatId,
    workspaceId: metadata.workspaceId as string,
    memberIds: memberIdsOf(metadata),
    lastMessageAt: metadata.lastMessageAt as string,
    ai: privateAiOn(metadata),
    notify: await notifyLevel(userId, privateConversation(chatId)),
    ...(await unreadFor(userId, privateConversation(chatId))),
  };
}

async function assertOnWorkspace(workspaceId: string, userIds: string[]): Promise<void> {
  const roles = await Promise.all(userIds.map((userId) => directRole(workspaceScope(workspaceId), userId)));
  if (roles.some((role) => !role)) throw badRequest("Everyone in a private chat must be on the Workspace");
}

async function chatsOf(workspaceId: string, userId: string): Promise<TableItem[]> {
  const links = (await queryByPk(userPk(userId), LINK_PREFIX)).filter((link) => link.workspaceId === workspaceId);
  const chats = await Promise.all(links.map((link) => getItem(chatPk(link.sk.slice(LINK_PREFIX.length)), METADATA_SK)));
  return chats.filter((chat): chat is TableItem => chat !== undefined);
}

/** The person's private chats on a Workspace, latest first. */
export async function listPrivateChats(workspaceId: string, userId: string): Promise<PrivateChat[]> {
  const chats = await chatsOf(workspaceId, userId);
  const sorted = chats.sort((a, b) => (b.lastMessageAt as string).localeCompare(a.lastMessageAt as string));
  return Promise.all(sorted.map((chat) => toPrivateChat(chat, userId)));
}

async function link(chatId: string, workspaceId: string, userId: string): Promise<void> {
  await putItem({ pk: userPk(userId), sk: linkSk(chatId), type: "PRIVATE_CHAT_LINK", workspaceId });
}

/** Starts a chat with others on the Workspace; with one other person, opens your existing direct message if there is one. */
export async function startPrivateChat(workspaceId: string, userId: string, rawUserIds: unknown): Promise<PrivateChat> {
  if (!Array.isArray(rawUserIds) || rawUserIds.some((id) => typeof id !== "string")) throw badRequest("userIds must be a list of user ids");
  const others = [...new Set(rawUserIds as string[])].filter((id) => id !== userId);
  if (others.length === 0) throw badRequest("Choose someone to chat with");
  await assertOnWorkspace(workspaceId, others);
  const memberIds = [userId, ...others];
  if (others.length === 1) {
    const existing = (await chatsOf(workspaceId, userId)).find((chat) => memberIdsOf(chat).length === 2 && memberIdsOf(chat).includes(others[0]));
    if (existing) return toPrivateChat(existing, userId);
  }
  const chatId = randomUUID();
  const now = new Date().toISOString();
  const metadata: TableItem = { pk: chatPk(chatId), sk: METADATA_SK, type: "PRIVATE_CHAT", workspaceId, memberIds, createdBy: userId, createdAt: now, lastMessageAt: now };
  await putItem(metadata);
  await putItem({ pk: workspacePk(workspaceId), sk: linkSk(chatId), type: "PRIVATE_CHAT_REF" });
  await Promise.all(memberIds.map((memberId) => link(chatId, workspaceId, memberId)));
  return toPrivateChat(metadata, userId);
}

/** A chat the person is in, while they're still on its Workspace; otherwise not found. */
export async function privateChatFor(chatId: string, userId: string): Promise<TableItem> {
  const metadata = await getItem(chatPk(chatId), METADATA_SK);
  if (!metadata || !memberIdsOf(metadata).includes(userId) || !(await directRole(workspaceScope(metadata.workspaceId as string), userId))) throw notFound("Chat");
  return metadata;
}

/** Who's in a chat, for notifying them; empty once it's gone. */
export async function privateChatMembers(chatId: string): Promise<string[]> {
  const metadata = await getItem(chatPk(chatId), METADATA_SK);
  return metadata ? memberIdsOf(metadata) : [];
}

export async function touchPrivateChat(chatId: string, at: string): Promise<void> {
  await updateItem(chatPk(chatId), METADATA_SK, { lastMessageAt: at });
}

/** Adds someone from the Workspace to a chat. */
export async function addToPrivateChat(chat: TableItem, userId: unknown, askedBy: string): Promise<PrivateChat> {
  if (typeof userId !== "string" || !userId) throw badRequest("userId is required");
  const workspaceId = chat.workspaceId as string;
  if (memberIdsOf(chat).includes(userId)) return toPrivateChat(chat, askedBy);
  await assertOnWorkspace(workspaceId, [userId]);
  const updated = await updateItem(chat.pk, METADATA_SK, { memberIds: [...memberIdsOf(chat), userId] });
  await link(idOf(chat), workspaceId, userId);
  return toPrivateChat(updated!, askedBy);
}

async function deletePrivateChat(chatId: string, workspaceId: string): Promise<void> {
  const items = await queryByPk(chatPk(chatId));
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
  await deleteItem(workspacePk(workspaceId), linkSk(chatId));
}

/** Takes the person out of a chat; the last one out deletes it. */
export async function leavePrivateChat(chat: TableItem, userId: string): Promise<void> {
  const chatId = idOf(chat);
  const memberIds = memberIdsOf(chat).filter((id) => id !== userId);
  await deleteItem(userPk(userId), linkSk(chatId));
  await forgetRead(userId, chatId);
  await forgetNotifyLevel(userId, chatId);
  if (memberIds.length === 0) await deletePrivateChat(chatId, chat.workspaceId as string);
  else await updateItem(chat.pk, METADATA_SK, { memberIds });
}

/** When someone leaves a Workspace, they leave its private chats. */
export async function leaveWorkspaceChats(workspaceId: string, userId: string): Promise<void> {
  for (const chat of await chatsOf(workspaceId, userId)) await leavePrivateChat(chat, userId);
}

/** A Workspace's private chats, with who's in each: for archiving them before it goes (SPACES.md). */
export async function workspacePrivateChats(workspaceId: string): Promise<{ id: string; memberIds: string[] }[]> {
  const refs = await queryByPk(workspacePk(workspaceId), LINK_PREFIX);
  const chats = await Promise.all(
    refs.map(async (ref) => {
      const id = ref.sk.slice(LINK_PREFIX.length);
      const metadata = await getItem(chatPk(id), METADATA_SK);
      return metadata ? { id, memberIds: memberIdsOf(metadata) } : undefined;
    }),
  );
  return chats.filter((chat) => chat !== undefined);
}

/** When a Workspace is deleted, so are its private chats and everyone's links to them. */
export async function deleteWorkspaceChats(workspaceId: string): Promise<void> {
  const refs = await queryByPk(workspacePk(workspaceId), LINK_PREFIX);
  for (const ref of refs) {
    const chatId = ref.sk.slice(LINK_PREFIX.length);
    const metadata = await getItem(chatPk(chatId), METADATA_SK);
    await Promise.all(
      ((metadata?.memberIds as string[] | undefined) ?? []).flatMap((memberId) => [deleteItem(userPk(memberId), linkSk(chatId)), forgetRead(memberId, chatId)]),
    );
    await deletePrivateChat(chatId, workspaceId);
  }
}

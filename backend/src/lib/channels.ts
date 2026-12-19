import type { ChatChannel } from "life-dashboard-shared-types";
import { deleteItem, getItem, putItem, queryByPk, updateItem, workspacePk } from "../db/client";
import { notFound } from "../http/errors";
import { type Conversation, forgetRead, unreadFor } from "./conversations";

/**
 * A Workspace's channels (CHAT.md): just #general for now, made the first
 * time anyone opens the Workspace's chat. Its messages sit in the
 * Workspace's partition under CHANNEL_MESSAGE#<channelId>#.
 */

export const GENERAL = "general";
const CHANNELS = [GENERAL];
const channelSk = (channelId: string) => `CHANNEL#${channelId}`;

export function channelConversation(workspaceId: string, channelId: string): Conversation {
  if (!CHANNELS.includes(channelId)) throw notFound("Channel");
  // Read marks live in the person's partition, so the id names the Workspace too.
  return { id: `workspace:${workspaceId}:${channelId}`, pk: workspacePk(workspaceId), prefix: `CHANNEL_MESSAGE#${channelId}#` };
}

async function ensureChannel(workspaceId: string, channelId: string): Promise<void> {
  const pk = workspacePk(workspaceId);
  if (await getItem(pk, channelSk(channelId))) return;
  await putItem({ pk, sk: channelSk(channelId), type: "CHANNEL", name: channelId, createdAt: new Date().toISOString() });
}

export async function listChannels(workspaceId: string, userId: string): Promise<ChatChannel[]> {
  return Promise.all(
    CHANNELS.map(async (channelId) => {
      await ensureChannel(workspaceId, channelId);
      return { id: channelId, name: channelId, ...(await unreadFor(userId, channelConversation(workspaceId, channelId))) };
    }),
  );
}

/** When a Workspace goes, so do its people's read marks for its channels. */
export async function forgetChannelReads(workspaceId: string, userIds: string[]): Promise<void> {
  await Promise.all(CHANNELS.flatMap((channelId) => userIds.map((userId) => forgetRead(userId, channelConversation(workspaceId, channelId).id))));
}

// ---- The manager listening (CHAT.md, The manager in the main channel) ----

/** How long #general has to be quiet before the manager reads it. */
export const LULL_MS = 2 * 60 * 1000;
/** Channels with messages the manager hasn't read, one item per Workspace, so the sweep finds them in one query. */
const WAITING_PK = "CHAT_WAITING";
const waitingSk = (workspaceId: string) => `WORKSPACE#${workspaceId}`;

/** A person posted in #general at `at`: the manager reads it once it's been quiet for a while. */
export async function markWaiting(workspaceId: string, at: string): Promise<void> {
  await putItem({ pk: WAITING_PK, sk: waitingSk(workspaceId), type: "CHAT_WAITING", workspaceId, lastMessageAt: at });
}

/** The Workspaces whose #general has been quiet since `now - LULL_MS`; each is taken off the list. */
export async function takeQuietChannels(now: Date): Promise<string[]> {
  const quietSince = new Date(now.getTime() - LULL_MS).toISOString();
  const quiet = (await queryByPk(WAITING_PK)).filter((item) => (item.lastMessageAt as string) <= quietSince);
  await Promise.all(quiet.map((item) => deleteItem(WAITING_PK, item.sk)));
  return quiet.map((item) => item.workspaceId as string);
}

/** The last #general message the manager has read, if it has read any. */
export async function listenedThrough(workspaceId: string): Promise<string | undefined> {
  return (await getItem(workspacePk(workspaceId), channelSk(GENERAL)))?.listenedThrough as string | undefined;
}

export async function setListenedThrough(workspaceId: string, messageId: string): Promise<void> {
  await ensureChannel(workspaceId, GENERAL);
  await updateItem(workspacePk(workspaceId), channelSk(GENERAL), { listenedThrough: messageId });
}

/** A Workspace's channel and its waiting mark go with it. */
export async function forgetWaiting(workspaceId: string): Promise<void> {
  await deleteItem(WAITING_PK, waitingSk(workspaceId));
}

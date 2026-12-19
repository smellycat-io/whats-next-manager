import type { ChatChannel } from "life-dashboard-shared-types";
import { TableItem, getItem, putItem, workspacePk } from "../db/client";
import { notFound } from "../http/errors";
import { type Conversation, forgetRead, unreadFor } from "./conversations";

/**
 * A Workspace's channels (CHAT.md): just #general for now, made the first
 * time anyone opens the Workspace's chat. Its messages sit in the
 * Workspace's partition under CHANNEL_MESSAGE#<channelId>#.
 */

export const GENERAL = "general";
const CHANNELS = [GENERAL];
export const channelSk = (channelId: string) => `CHANNEL#${channelId}`;

/** A channel's AI switch (CHAT.md): on unless someone turned it off. */
export function channelAiOn(channel: TableItem | undefined): boolean {
  return (channel?.aiOn as boolean | undefined) ?? true;
}

export function channelConversation(workspaceId: string, channelId: string): Conversation {
  if (!CHANNELS.includes(channelId)) throw notFound("Channel");
  // Read marks live in the person's partition, so the id names the Workspace too.
  return { id: `workspace:${workspaceId}:${channelId}`, pk: workspacePk(workspaceId), prefix: `CHANNEL_MESSAGE#${channelId}#` };
}

export async function ensureChannel(workspaceId: string, channelId: string): Promise<void> {
  const pk = workspacePk(workspaceId);
  if (await getItem(pk, channelSk(channelId))) return;
  await putItem({ pk, sk: channelSk(channelId), type: "CHANNEL", name: channelId, createdAt: new Date().toISOString() });
}

export async function listChannels(workspaceId: string, userId: string): Promise<ChatChannel[]> {
  return Promise.all(
    CHANNELS.map(async (channelId) => {
      await ensureChannel(workspaceId, channelId);
      const channel = await getItem(workspacePk(workspaceId), channelSk(channelId));
      return { id: channelId, name: channelId, ai: channelAiOn(channel), ...(await unreadFor(userId, channelConversation(workspaceId, channelId))) };
    }),
  );
}

/** When a Workspace goes, so do its people's read marks for its channels. */
export async function forgetChannelReads(workspaceId: string, userIds: string[]): Promise<void> {
  await Promise.all(CHANNELS.flatMap((channelId) => userIds.map((userId) => forgetRead(userId, channelConversation(workspaceId, channelId).id))));
}


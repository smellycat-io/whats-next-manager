import type { ChatMessage, NotifyLevel } from "life-dashboard-shared-types";
import { chatHash, memberName, privateChatName } from "life-dashboard-task-rules";
import { getItem, workspacePk } from "../db/client";
import { METADATA_SK } from "../db/keys";
import { type ChatTarget, conversationOf, fromManager } from "../lib/chat-listening";
import { notifyLevel } from "../lib/chat-notify-levels";
import { messageItem, toChatMessage } from "../lib/conversations";
import { listMembers } from "../lib/members";
import { privateChatMembers } from "../lib/private-chats";
import { devicesOf, removeDevice } from "../lib/push-devices";
import { workspaceScope } from "../lib/scopes";
import { type PushMessage, sendWebPush } from "./web-push";

/**
 * Notifying people of a new chat message (CHAT.md, Notifications). Runs in
 * the background function after the message is saved: everyone in the
 * conversation but the sender, at their notify level, on every device
 * they've turned notifications on for. The web app's service worker skips
 * showing it when that chat is already on screen.
 */

/** How much of the message a notification shows. */
export const PREVIEW_CHARS = 150;

/** Whether a message notifies someone at their level: everything, or what's for them (an @mention, or a manager's report). */
export function notifies(level: NotifyLevel, message: ChatMessage, userId: string): boolean {
  if (level === "all") return true;
  return level === "mentions" && (message.mentions.includes(userId) || message.report !== undefined);
}

const preview = (text: string) => (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS - 1)}…` : text);

export async function notifyMessage(target: ChatTarget, messageId: string): Promise<void> {
  const conversation = conversationOf(target);
  const item = await messageItem(conversation, messageId);
  if (!item) return;
  const message = toChatMessage(conversation, item);
  const people = await listMembers(workspaceScope(target.workspaceId));
  const nameOf = (userId: string) => {
    if (fromManager(userId)) return "Manager";
    const person = people.find((member) => member.userId === userId);
    return person ? memberName({ email: person.email as string | null, displayName: person.displayName as string | null }) : "Someone";
  };
  const workspace = await getItem(workspacePk(target.workspaceId), METADATA_SK);
  const memberIds = target.chatId ? await privateChatMembers(target.chatId) : people.map((person) => person.userId);
  const sender = nameOf(message.sentBy);

  const titleFor = (userId: string) => {
    if (!target.chatId) return `${sender} in ${workspace?.name ?? "the Workspace"} #general`;
    // In a group chat, who else it went to: "Sam, to you and Bo".
    const others = memberIds.filter((id) => id !== userId && id !== message.sentBy);
    return others.length > 0 ? `${sender}, to you and ${privateChatName({ memberIds: others }, userId, nameOf)}` : sender;
  };

  await Promise.all(
    memberIds
      .filter((userId) => userId !== message.sentBy)
      .map(async (userId) => {
        if (!notifies(await notifyLevel(userId, conversation), message, userId)) return;
        const push: PushMessage = { title: titleFor(userId), body: preview(message.text), url: `/${chatHash(target.workspaceId, target.chatId ?? null)}`, tag: conversation.id };
        await Promise.all(
          (await devicesOf(userId)).map(async (device) => {
            try {
              if (!(await sendWebPush(device, push))) await removeDevice(userId, device.id);
            } catch (error) {
              // One device's push service failing doesn't stop the rest.
              console.error("Sending a notification failed", error);
            }
          }),
        );
      }),
  );
}

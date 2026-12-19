import { CHAT_MANAGER_ID, type ChatMessage } from "life-dashboard-shared-types";
import { CHANNELS, channelConversation } from "./channels";
import { allMessages } from "./conversations";
import { type Drive, NOTE_MAX_BYTES, createDriveItem, createReadOnlyNote } from "./drive";
import { listMembers } from "./members";
import { privateConversation, workspacePrivateChats } from "./private-chats";
import { workspaceScope } from "./scopes";
import { spaceFrom } from "./spaces";

/**
 * Keeps a Workspace's chat as read-only transcripts when it stops being a
 * Workspace (SPACES.md, Changing a space's kind). Its channels go into the
 * Documents of the space it becomes, in an "Archived from <name>" folder.
 * A private chat is only ever its members', so each of them gets it in
 * their own Home's Documents instead.
 */
export async function archiveWorkspaceChats(workspaceId: string, workspaceName: string, into: Drive, byUserId: string): Promise<void> {
  const people = await listMembers(workspaceScope(workspaceId));
  const nameOf = (userId: string) => {
    if (userId === CHAT_MANAGER_ID) return "Manager";
    const person = people.find((each) => each.userId === userId);
    return (person?.displayName as string | null) ?? (person?.email as string | null)?.split("@")[0] ?? "Someone who left";
  };
  const folderName = `Archived from ${workspaceName}`;
  const today = new Date().toISOString().slice(0, 10);

  let channelFolder: string | undefined;
  for (const channelId of CHANNELS) {
    const messages = await allMessages(channelConversation(workspaceId, channelId));
    if (!messages.length) continue;
    channelFolder ??= await folder(into, byUserId, folderName);
    await writeTranscript(into, byUserId, channelFolder, `#${channelId}`, `#${channelId} in ${workspaceName}, archived ${today}.`, messages, nameOf);
  }

  const homeFolders = new Map<string, string>();
  for (const chat of await workspacePrivateChats(workspaceId)) {
    const messages = await allMessages(privateConversation(chat.id));
    if (!messages.length) continue;
    for (const memberId of chat.memberIds) {
      const home = spaceFrom({ kind: "home", id: memberId, ownerId: memberId }).drive;
      if (!homeFolders.has(memberId)) homeFolders.set(memberId, await folder(home, memberId, folderName));
      const others = chat.memberIds.filter((id) => id !== memberId).map(nameOf).join(", ") || "yourself";
      const title = `Private chat with ${others}`;
      await writeTranscript(home, memberId, homeFolders.get(memberId)!, title, `${title} in ${workspaceName}, archived ${today}. Only the people in it have this.`, messages, nameOf);
    }
  }
}

async function folder(drive: Drive, userId: string, name: string): Promise<string> {
  const made = await createDriveItem(drive, userId, { kind: "folder", name, parentId: null });
  return drive.items.idOf(made);
}

/** One note per transcript, split into parts when it's longer than a note holds. */
async function writeTranscript(drive: Drive, userId: string, parentId: string, name: string, heading: string, messages: ChatMessage[], nameOf: (userId: string) => string) {
  const lines = messages.map((message) => `**${nameOf(message.sentBy)}** · ${message.createdAt.slice(0, 16).replace("T", " ")} UTC\n${message.text}\n`);
  const parts: string[][] = [[]];
  let size = Buffer.byteLength(heading) + 64;
  for (const line of lines) {
    const bytes = Buffer.byteLength(line) + 1;
    if (size + bytes > NOTE_MAX_BYTES && parts.at(-1)!.length) {
      parts.push([]);
      size = Buffer.byteLength(heading) + 64;
    }
    parts.at(-1)!.push(line);
    size += bytes;
  }
  for (const [at, part] of parts.entries()) {
    const partName = parts.length > 1 ? `${name} (part ${at + 1} of ${parts.length})` : name;
    await createReadOnlyNote(drive, userId, { name: partName, parentId, body: `${heading}\n\n${part.join("\n")}` });
  }
}

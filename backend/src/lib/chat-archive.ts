import { CHAT_MANAGER_ID, type ChatMessage, TRACKER_TEMPLATE, type TrackerTab } from "life-dashboard-shared-types";
import { queryByPk } from "../db/client";
import { CHANNELS, channelConversation } from "./channels";
import { allMessages } from "./conversations";
import { type Drive, NOTE_MAX_BYTES, addStoredFile, createDriveItem, createReadOnlyNote } from "./drive";
import { listMembers } from "./members";
import { privateConversation, workspacePrivateChats } from "./private-chats";
import { workspaceScope } from "./scopes";
import { type Space, spaceFrom } from "./spaces";

/**
 * Keeping what a space loses when it changes kind (SPACES.md, Changing a
 * space's kind), in an "Archived from <name>" folder of the Documents it
 * goes to: a Workspace's chat as read-only transcripts, and a tracker as
 * spreadsheets (CSV, one per tab). A private chat is only ever its
 * members', so each of them gets it in their own Home's Documents instead.
 */
export class Archive {
  private folderId: string | undefined;
  private readonly today = new Date().toISOString().slice(0, 10);

  constructor(
    private readonly into: Drive,
    private readonly userId: string,
    private readonly spaceName: string,
  ) {}

  /** The archive folder, made the first time something goes in it. */
  private async folder(): Promise<string> {
    this.folderId ??= await archiveFolder(this.into, this.userId, this.spaceName);
    return this.folderId;
  }

  async workspaceChats(workspaceId: string): Promise<void> {
    const people = await listMembers(workspaceScope(workspaceId));
    const nameOf = (userId: string) => {
      if (userId === CHAT_MANAGER_ID) return "Manager";
      const person = people.find((each) => each.userId === userId);
      return (person?.displayName as string | null) ?? (person?.email as string | null)?.split("@")[0] ?? "Someone who left";
    };
    for (const channelId of CHANNELS) {
      const messages = await allMessages(channelConversation(workspaceId, channelId));
      if (messages.length) await writeTranscript(this.into, this.userId, await this.folder(), `#${channelId}`, `#${channelId} in ${this.spaceName}, archived ${this.today}.`, messages, nameOf);
    }
    const homeFolders = new Map<string, string>();
    for (const chat of await workspacePrivateChats(workspaceId)) {
      const messages = await allMessages(privateConversation(chat.id));
      if (!messages.length) continue;
      for (const memberId of chat.memberIds) {
        const home = spaceFrom({ kind: "home", id: memberId, ownerId: memberId }).drive;
        if (!homeFolders.has(memberId)) homeFolders.set(memberId, await archiveFolder(home, memberId, this.spaceName));
        const title = `Private chat with ${chat.memberIds.filter((id) => id !== memberId).map(nameOf).join(", ") || "yourself"}`;
        await writeTranscript(home, memberId, homeFolders.get(memberId)!, title, `${title} in ${this.spaceName}, archived ${this.today}. Only the people in it have this.`, messages, nameOf);
      }
    }
  }

  /** The space's tracker, one CSV per tab that has rows, its columns as the tracker shows them. */
  async tracker(space: Space): Promise<void> {
    const rows = await queryByPk(space.pk, space.tracker.prefix);
    for (const tab of Object.keys(TRACKER_TEMPLATE) as TrackerTab[]) {
      const inTab = rows.filter((row) => row.tab === tab).sort((a, b) => (a.position as number) - (b.position as number));
      if (!inTab.length) continue;
      const { label, columns, ledByColumns = [] } = TRACKER_TEMPLATE[tab];
      // Led rows have a few columns of their own ("Progress notes"), so the sheet has both.
      const all = [...columns, ...ledByColumns.filter((column) => !columns.some((each) => each.id === column.id))];
      const lines = [
        [...all.map((column) => column.label), "Led by", "Client's answers"],
        ...inTab.map((row) => [...all.map((column) => ((row.cells as Record<string, string> | undefined) ?? {})[column.id] ?? ""), (row.ledBy as string | undefined) ?? "", (row.clientAnswer as string | undefined) ?? ""]),
      ].map((cells) => cells.map(csvCell).join(","));
      await addStoredFile(this.into, this.userId, {
        name: `Tracker - ${label}.csv`,
        parentId: await this.folder(),
        mimeType: "text/csv",
        bytes: new TextEncoder().encode(`${lines.join("\r\n")}\r\n`),
      });
    }
  }
}

const csvCell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

async function archiveFolder(drive: Drive, userId: string, spaceName: string): Promise<string> {
  return drive.items.idOf(await createDriveItem(drive, userId, { kind: "folder", name: `Archived from ${spaceName}`, parentId: null }));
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

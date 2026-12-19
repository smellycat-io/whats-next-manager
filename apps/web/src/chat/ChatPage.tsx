import { useEffect, useState } from "react";
import type { ConversationRef } from "life-dashboard-api-client";
import { type ProjectMember, type Workspace, can } from "life-dashboard-shared-types";
import { badgeCount, badgeText, memberName, privateChatName } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";
import { ConfirmButton } from "../projects/ConfirmButton";
import { chatHash } from "./chat-hash";
import { ConversationView } from "./ConversationView";
import type { WorkspaceChats } from "life-dashboard-team-chat";
import { Heading } from "../layout/Heading";

interface ChatPageProps {
  workspace: Workspace;
  /** A private chat's id; null for #general. */
  chatId: string | null;
  chats: WorkspaceChats | undefined;
  onChatsChanged: () => Promise<void>;
  currentUserId: string | null;
}

/** A Workspace's team chat (CHAT.md): #general and the person's private chats beside the open conversation. */
export function ChatPage({ workspace, chatId, chats, onChatsChanged, currentUserId }: ChatPageProps) {
  const [people, setPeople] = useState<ProjectMember[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<"new" | "add" | null>(null);

  useEffect(() => {
    api.listMembers({ kind: "workspace", id: workspace.id }).then(setPeople, () => undefined);
  }, [workspace.id]);

  const nameOf = (userId: string) => {
    const person = people.find((member) => member.userId === userId);
    return person ? memberName(person) : "Someone";
  };
  const open = chatId ? chats?.privateChats.find((chat) => chat.id === chatId) : undefined;
  const conversation: ConversationRef = chatId ? { kind: "private", chatId } : { kind: "channel", workspaceId: workspace.id, channelId: "general" };

  async function attempt(change: () => Promise<unknown>, failure: string) {
    setError(null);
    try {
      await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
    }
  }

  async function chooseSomeone(userId: string) {
    setChoosing(null);
    if (choosing === "add" && chatId) {
      await attempt(() => api.addToPrivateChat(chatId, userId), "Couldn't add them");
      await onChatsChanged();
      return;
    }
    await attempt(async () => {
      const chat = await api.startPrivateChat(workspace.id, [userId]);
      await onChatsChanged();
      window.location.hash = chatHash(workspace.id, chat.id);
    }, "Couldn't start the chat");
  }

  async function switchAi(on: boolean) {
    await attempt(() => api.setChatAi(conversation, on), on ? "Couldn't add the AI" : "Couldn't take the AI out");
    await onChatsChanged();
  }

  async function leave() {
    if (!chatId) return;
    await attempt(() => api.leavePrivateChat(chatId), "Couldn't leave");
    await onChatsChanged();
    window.location.hash = chatHash(workspace.id);
  }

  const badge = (count: number) => count > 0 && <span className="nav-badge">{badgeText(count)}</span>;
  const general = chats?.channels[0];
  const notIn = (memberIds: string[]) => people.filter((person) => !memberIds.includes(person.userId));

  const chooser = choosing && (
    <ul className="team-people" aria-label={choosing === "new" ? "Start a chat with" : "Add to this chat"}>
      {notIn(choosing === "add" && open ? open.memberIds : currentUserId ? [currentUserId] : []).map((person) => (
        <li key={person.userId}>
          <button type="button" className="quiet" onClick={() => void chooseSomeone(person.userId)}>
            {memberName(person)}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="team-chat">
      <nav className="team-chat-list" aria-label={`${workspace.name} chat`}>
        <Heading level={1}>{workspace.name}</Heading>
        <a href={chatHash(workspace.id)} className={`team-chat-link${!chatId ? " active" : ""}${general?.unread ? " unread" : ""}`} aria-current={!chatId ? "page" : undefined}>
          # general {general && badge(badgeCount(general, false))}
        </a>
        <Heading level={3}>Private chats</Heading>
        {chats?.privateChats.length === 0 && <p className="chat-meta">None yet.</p>}
        {chats?.privateChats.map((chat) => (
          <a
            key={chat.id}
            href={chatHash(workspace.id, chat.id)}
            className={`team-chat-link${chat.id === chatId ? " active" : ""}${chat.unread ? " unread" : ""}`}
            aria-current={chat.id === chatId ? "page" : undefined}
          >
            {privateChatName(chat, currentUserId ?? "", nameOf)} {badge(badgeCount(chat, true))}
          </a>
        ))}
        <button type="button" className="quiet" onClick={() => setChoosing(choosing === "new" ? null : "new")}>
          + New private chat
        </button>
        {choosing === "new" && chooser}
      </nav>
      <div className="team-chat-main">
        {error && <p className="status error">{error}</p>}
        {chatId && !open && chats ? (
          <p className="empty">That chat isn't here. It may have been left or deleted.</p>
        ) : (
          <ConversationView
            key={chatId ?? "general"}
            conversation={conversation}
            title={open ? privateChatName(open, currentUserId ?? "", nameOf) : "# general"}
            about={open ? `Only ${open.memberIds.length === 2 ? "the two of you" : "the people in it"} can see it.` : `Everyone on ${workspace.name} reads it.`}
            ai={(open ?? general)?.ai ?? false}
            notify={(open ?? general)?.notify ?? (open ? "all" : "mentions")}
            onNotify={(level) => void attempt(() => api.setChatNotify(conversation, level), "Couldn't change notifications").then(onChatsChanged)}
            // Anyone in a private chat; for #general, those who run the Workspace.
            onSwitchAi={open || can(workspace.role, "settings", "edit") ? (on) => void switchAi(on) : undefined}
            currentUserId={currentUserId}
            nameOf={nameOf}
            canPost={open ? true : can(workspace.role, "chat", "edit")}
            moderates={!open && can(workspace.role, "settings", "edit")}
            actions={
              open && (
                <span className="team-conversation-actions">
                  <button type="button" className="quiet" onClick={() => setChoosing(choosing === "add" ? null : "add")}>
                    Add someone
                  </button>
                  <ConfirmButton confirmLabel="Leave it" onConfirm={() => void leave()}>
                    Leave
                  </ConfirmButton>
                </span>
              )
            }
          />
        )}
        {choosing === "add" && chooser}
      </div>
    </div>
  );
}

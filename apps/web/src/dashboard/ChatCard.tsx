import { useEffect, useState } from "react";
import type { ChatMessage, ProjectMember, Workspace } from "life-dashboard-shared-types";
import { badgeCount, badgeText, memberName, mentionsName, privateChatName, senderName, type TaskDirectory } from "life-dashboard-task-rules";
import { api } from "../api";
import { chatHash } from "../chat/chat-hash";
import { useTeamChats } from "../chat/TeamChatsContext";
import { Heading } from "../layout/Heading";
import type { CardsOf } from "./useSpaceQuestions";

const SHOWN = 3;

interface ChatCardProps {
  of: CardsOf;
  directory: TaskDirectory;
  currentUserId: string | null;
  /** Home's Chat view lists every conversation, not just the unread ones. */
  everything?: boolean;
}

/**
 * The dashboards' Chat card (CHAT.md, Dashboards): Home lists unread
 * conversations across Workspaces, a Workspace shows its latest #general
 * messages, and a Workspace's project only the ones that mention it.
 */
export function ChatCard({ of, directory, currentUserId, everything = false }: ChatCardProps) {
  if (of.kind === "home") return <HomeChats directory={directory} currentUserId={currentUserId} everything={everything} />;
  const project = of.kind === "project" ? directory.project(of.id) : undefined;
  const workspace = directory.workspace(project ? (project.workspaceId ?? "") : of.id);
  if (!workspace) return null;
  return <GeneralPreview workspace={workspace} aboutProject={project?.name} />;
}

/** Each conversation with something new, across Workspaces; or all of them. */
function HomeChats({ directory, currentUserId, everything }: { directory: TaskDirectory; currentUserId: string | null; everything: boolean }) {
  const { chats } = useTeamChats();
  const people = useWorkspacePeople(directory.workspacesByName().map((workspace) => workspace.id));
  const rows = directory.workspacesByName().flatMap((workspace) => {
    const these = chats.get(workspace.id);
    if (!these) return [];
    const nameOf = nameIn(people.get(workspace.id) ?? []);
    return [
      ...these.channels.map((channel) => ({ key: `${workspace.id}/general`, label: `# ${channel.name}`, where: `${workspace.name} · everyone`, unread: channel.unread, badge: badgeCount(channel, false), hash: chatHash(workspace.id) })),
      ...these.privateChats.map((chat) => ({ key: chat.id, label: privateChatName(chat, currentUserId ?? "", nameOf), where: `${workspace.name} · private`, unread: chat.unread, badge: badgeCount(chat, true), hash: chatHash(workspace.id, chat.id) })),
    ];
  });
  const shown = everything ? rows : rows.filter((row) => row.unread > 0);
  const first = directory.workspacesByName()[0];

  return (
    <section className="dash-card chat-card" aria-labelledby="chat-card-title">
      <header className="dash-card-header">
        <Heading level={2} id="chat-card-title">
          Chat
        </Heading>
        {first && (
          <a className="dash-card-link" href={chatHash(first.id)}>
            Open chat
          </a>
        )}
      </header>
      {rows.length === 0 ? (
        <p className="hint">Team chat lives in a Workspace.</p>
      ) : shown.length === 0 ? (
        <p className="hint">Nothing new.</p>
      ) : (
        <ul className="chat-card-list">
          {shown.map((row) => (
            <li key={row.key}>
              <a href={row.hash} className={row.unread > 0 ? "unread" : undefined}>
                <span>
                  <span className="chat-card-name">{row.label}</span>
                  <span className="hint"> {row.where}</span>
                </span>
                {row.badge > 0 && <span className="nav-badge">{badgeText(row.badge)}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A Workspace's latest #general messages, or, for one of its projects, the ones that name it. */
function GeneralPreview({ workspace, aboutProject }: { workspace: Workspace; aboutProject?: string }) {
  const { chats } = useTeamChats();
  const general = chats.get(workspace.id)?.channels[0];
  const people = useWorkspacePeople([workspace.id]).get(workspace.id) ?? [];
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const unread = general?.unread ?? 0;

  // Reads the newest page again whenever the unread count moves, without marking anything read.
  useEffect(() => {
    let current = true;
    api.chatMessages({ kind: "channel", workspaceId: workspace.id, channelId: "general" }).then(
      (page) => current && setMessages(page),
      () => current && setMessages([]),
    );
    return () => {
      current = false;
    };
  }, [workspace.id, unread]);

  const nameOf = nameIn(people);
  const relevant = (messages ?? []).filter((message) => !message.deleted && (!aboutProject || mentionsName(message.text, aboutProject)));
  const shown = relevant.slice(-SHOWN);
  const hash = chatHash(workspace.id);

  return (
    <section className="dash-card chat-card" aria-labelledby="chat-card-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="chat-card-title">
            {aboutProject ? `${aboutProject} in # general` : "# general"}
          </Heading>
          <p className="dash-card-sub">{aboutProject ? `Messages that mention ${aboutProject}` : unread > 0 ? `${workspace.name} · ${unread} new` : `${workspace.name} · everyone`}</p>
        </div>
        <a className="dash-card-link" href={hash}>
          Open chat
        </a>
      </header>
      {messages === null ? (
        <p className="hint">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="hint">{aboutProject ? `Nothing about ${aboutProject} lately.` : "No messages yet."}</p>
      ) : (
        <ul className="chat-card-messages">
          {shown.map((message) => (
            <li key={message.id}>
              <strong>{senderName(message.sentBy, null, nameOf)}</strong> {message.text}
            </li>
          ))}
        </ul>
      )}
      <a className="dash-card-link" href={hash}>
        Reply in #general
      </a>
    </section>
  );
}

const nameIn = (people: ProjectMember[]) => (userId: string) => {
  const person = people.find((member) => member.userId === userId);
  return person ? memberName(person) : "Someone";
};

/** Each Workspace's people, for senders' names. */
function useWorkspacePeople(workspaceIds: string[]): Map<string, ProjectMember[]> {
  const [people, setPeople] = useState<Map<string, ProjectMember[]>>(new Map());
  const key = workspaceIds.join(",");
  useEffect(() => {
    let current = true;
    void Promise.all(workspaceIds.map(async (id) => [id, await api.listMembers({ kind: "workspace", id }).catch(() => [])] as const)).then((loaded) => current && setPeople(new Map(loaded)));
    return () => {
      current = false;
    };
  }, [key]);
  return people;
}

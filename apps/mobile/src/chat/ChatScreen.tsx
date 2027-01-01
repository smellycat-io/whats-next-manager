import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ProjectMember, Workspace } from "life-dashboard-shared-types";
import type { WorkspaceChats } from "life-dashboard-team-chat";
import { badgeCount, badgeText, memberName, privateChatName } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { Button } from "../Button";
import { Heading } from "../Heading";
import { StatusMessage } from "../StatusMessage";
import { useServices } from "../services";
import { colors, radius, radiusPill, spacing, type } from "../theme";
import { ConversationScreen } from "./ConversationScreen";

interface ChatScreenProps {
  workspaces: Workspace[];
  chats: Map<string, WorkspaceChats>;
  onChatsChanged: () => Promise<void>;
  currentUserId: string | null;
}

/** Which conversation is open: a Workspace's #general (chatId null) or one of its private chats. */
interface Open {
  workspaceId: string;
  chatId: string | null;
}

/** The Chat tab (CHAT.md, In the apps): each Workspace's #general and private chats, and the open conversation. */
export function ChatScreen({ workspaces, chats, onChatsChanged, currentUserId }: ChatScreenProps) {
  const { api } = useServices();
  const [people, setPeople] = useState<Map<string, ProjectMember[]>>(new Map());
  const [open, setOpen] = useState<Open | null>(null);
  const [choosingFor, setChoosingFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = workspaces.map((workspace) => workspace.id).join(",");

  useEffect(() => {
    void Promise.all(workspaces.map(async (workspace) => [workspace.id, await api.listMembers({ kind: "workspace", id: workspace.id }).catch(() => [])] as const)).then((loaded) =>
      setPeople(new Map(loaded)),
    );
  }, [api, key]);

  const nameIn = (workspaceId: string) => (userId: string) => {
    const person = people.get(workspaceId)?.find((member) => member.userId === userId);
    return person ? memberName(person) : "Someone";
  };

  async function startChat(workspaceId: string, userId: string) {
    setChoosingFor(null);
    setError(null);
    try {
      const chat = await api.startPrivateChat(workspaceId, [userId]);
      await onChatsChanged();
      setOpen({ workspaceId, chatId: chat.id });
    } catch (startError) {
      setError(`Couldn't start the chat: ${messageOf(startError)}`);
    }
  }

  const openWorkspace = open && workspaces.find((workspace) => workspace.id === open.workspaceId);
  if (open && openWorkspace) {
    const chat = open.chatId ? chats.get(open.workspaceId)?.privateChats.find((each) => each.id === open.chatId) : undefined;
    return (
      <ConversationScreen
        key={`${open.workspaceId}/${open.chatId ?? "general"}`}
        workspace={openWorkspace}
        chatId={open.chatId}
        chat={chat}
        ai={(open.chatId ? chat : chats.get(open.workspaceId)?.channels[0])?.ai ?? false}
        people={people.get(open.workspaceId) ?? []}
        currentUserId={currentUserId}
        onChatsChanged={onChatsChanged}
        onBack={() => setOpen(null)}
      />
    );
  }

  const row = (label: string, count: number, unread: boolean, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={count > 0 ? `${label}, ${count} unread` : label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={[styles.rowLabel, unread && styles.unread]} numberOfLines={1}>
        {label}
      </Text>
      {count > 0 && <Text style={styles.badge}>{badgeText(count)}</Text>}
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Heading level={1}>Chat</Heading>
      {error && <StatusMessage text={error} error />}
      {workspaces.length === 0 && <Text style={styles.hint}>Team chat lives in a Workspace. Join or make one to start.</Text>}
      {workspaces.map((workspace) => {
        const these = chats.get(workspace.id);
        const general = these?.channels[0];
        const nameOf = nameIn(workspace.id);
        const others = (people.get(workspace.id) ?? []).filter((person) => person.userId !== currentUserId);
        return (
          <View key={workspace.id} style={styles.workspace}>
            <Heading level={3}>{workspace.name}</Heading>
            {row("# general", general ? badgeCount(general, false) : 0, (general?.unread ?? 0) > 0, () => setOpen({ workspaceId: workspace.id, chatId: null }))}
            {these?.privateChats.map((chat) =>
              row(privateChatName(chat, currentUserId ?? "", nameOf), badgeCount(chat, true), chat.unread > 0, () => setOpen({ workspaceId: workspace.id, chatId: chat.id })),
            )}
            <Button label={choosingFor === workspace.id ? "Cancel" : "+ New private chat"} onPress={() => setChoosingFor(choosingFor === workspace.id ? null : workspace.id)} quiet />
            {choosingFor === workspace.id &&
              (others.length === 0 ? <Text style={styles.hint}>No one else is on {workspace.name} yet.</Text> : others.map((person) => <Button key={person.userId} label={memberName(person)} onPress={() => void startChat(workspace.id, person.userId)} quiet />))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  workspace: { gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md, paddingHorizontal: spacing.md },
  pressed: { backgroundColor: colors.surfaceSunk },
  rowLabel: { ...type.body, color: colors.text, flexShrink: 1 },
  unread: { fontWeight: "700" },
  badge: { ...type.label, color: colors.accentText, backgroundColor: colors.accent, borderRadius: radiusPill, overflow: "hidden", paddingHorizontal: spacing.sm },
  hint: { ...type.small, color: colors.muted },
});

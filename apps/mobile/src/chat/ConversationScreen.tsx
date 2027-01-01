import { useEffect, useRef, useState } from "react";
import { Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Switch, Text, View } from "react-native";
import { type PrivateChat, type ProjectMember, type Workspace, can } from "life-dashboard-shared-types";
import { useConversation } from "life-dashboard-team-chat";
import { AI_ON_NOTICE, canUndoReport, groupMessages, memberName, privateChatName, senderName } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { Button } from "../Button";
import { Heading } from "../Heading";
import { ManagerActions } from "../ManagerActions";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { useServices } from "../services";
import { colors, radius, spacing, type } from "../theme";
import { conversationHost } from "./host";

interface ConversationScreenProps {
  workspace: Workspace;
  /** A private chat's id; null for #general. */
  chatId: string | null;
  /** The private chat, once the list has it. */
  chat: PrivateChat | undefined;
  /** Whether the conversation's AI switch is on (CHAT.md). */
  ai: boolean;
  people: ProjectMember[];
  currentUserId: string | null;
  onChatsChanged: () => Promise<void>;
  onBack: () => void;
}

const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/**
 * One conversation on the phone (CHAT.md, In the apps): messages by sender
 * and day, and a box that the keyboard pushes up. Long-press your own
 * message to edit or delete it; owners can delete anyone's in #general.
 */
export function ConversationScreen({ workspace, chatId, chat, ai, people, currentUserId, onChatsChanged, onBack }: ConversationScreenProps) {
  const { api } = useServices();
  const conversation = chatId ? ({ kind: "private", chatId } as const) : ({ kind: "channel", workspaceId: workspace.id, channelId: "general" } as const);
  const { messages, hasOlder, error, loadOlder, send, edit, remove, undoReport, decideReport } = useConversation(api, conversation, conversationHost);
  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const followNew = useRef(true);
  const lastId = messages?.at(-1)?.id;

  const nameOf = (userId: string) => {
    const person = people.find((member) => member.userId === userId);
    return person ? memberName(person) : "Someone";
  };
  const title = chatId ? (chat ? privateChatName(chat, currentUserId ?? "", nameOf) : "Private chat") : "# general";
  const about = chatId ? "Only the people in it can see it." : `Everyone on ${workspace.name} reads it.`;
  // Anyone in a private chat; for #general, those who run the Workspace.
  const switchesAi = Boolean(chatId) || can(workspace.role, "settings", "edit");
  const canPost = chatId ? true : can(workspace.role, "chat", "edit");
  const moderates = !chatId && can(workspace.role, "settings", "edit");

  // Android's back button returns to the chat list rather than leaving the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  // A new message at the bottom scrolls down to it; older ones loaded at the top don't.
  useEffect(() => {
    followNew.current = true;
  }, [lastId]);

  async function submit() {
    if (!text.trim() || sending) return;
    setSending(true);
    const done = editingId ? await edit(editingId, text) : await send(text);
    if (done) {
      setText("");
      setEditingId(null);
    }
    setSending(false);
  }

  function confirmDelete(messageId: string) {
    Alert.alert("Delete this message?", "Everyone in the chat will see it was deleted.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete it", style: "destructive", onPress: () => void remove(messageId) },
    ]);
  }

  function startEdit(messageId: string, messageText: string) {
    setEditingId(messageId);
    setText(messageText);
  }

  function cancelEdit() {
    setEditingId(null);
    setText("");
  }

  function messageActions(messageId: string, mine: boolean, messageText: string) {
    const editing = { text: "Edit", onPress: () => startEdit(messageId, messageText) };
    const deleting = { text: "Delete", style: "destructive" as const, onPress: () => confirmDelete(messageId) };
    Alert.alert("This message", undefined, [...(mine ? [editing] : []), deleting, { text: "Cancel", style: "cancel" }]);
  }

  async function attempt(change: () => Promise<unknown>, failure: string) {
    setActionError(null);
    try {
      await change();
      await onChatsChanged();
      return true;
    } catch (changeError) {
      setActionError(`${failure}: ${messageOf(changeError)}`);
      return false;
    }
  }

  function confirmLeave() {
    if (!chatId) return;
    Alert.alert("Leave this chat?", "You won't see its messages any more.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave it", style: "destructive", onPress: () => void attempt(() => api.leavePrivateChat(chatId), "Couldn't leave").then((left) => left && onBack()) },
    ]);
  }

  const notIn = people.filter((person) => !(chat?.memberIds ?? []).includes(person.userId));

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={styles.header}>
        <Button label={`‹ ${workspace.name}`} onPress={onBack} quiet />
        <Heading level={2}>{title}</Heading>
        <Text style={styles.meta}>{about}</Text>
        {switchesAi && (
          <View style={styles.aiSwitch}>
            <Text style={styles.aiLabel}>AI</Text>
            <Switch value={ai} accessibilityLabel="AI in this chat" onValueChange={(on) => void attempt(() => api.setChatAi(conversation, on), on ? "Couldn't add the AI" : "Couldn't take the AI out").then(onChatsChanged)} />
          </View>
        )}
        {ai && <Text style={styles.aiNotice}>{AI_ON_NOTICE}</Text>}
        {chat && (
          <View style={styles.actions}>
            <Button label={adding ? "Cancel" : "Add someone"} onPress={() => setAdding(!adding)} quiet />
            <Button label="Leave" onPress={confirmLeave} quiet />
          </View>
        )}
        {adding &&
          chatId &&
          notIn.map((person) => (
            <Button key={person.userId} label={memberName(person)} onPress={() => void attempt(() => api.addToPrivateChat(chatId, person.userId), "Couldn't add them").then(() => setAdding(false))} quiet />
          ))}
      </View>
      <ScrollView
        ref={scroll}
        style={styles.messages}
        contentContainerStyle={styles.messagesContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (!followNew.current) return;
          followNew.current = false;
          scroll.current?.scrollToEnd({ animated: false });
        }}
      >
        {hasOlder && <Button label="Show earlier messages" onPress={() => void loadOlder()} quiet />}
        {messages === null && !error && <Text style={styles.meta}>Loading…</Text>}
        {messages?.length === 0 && <Text style={styles.meta}>No messages yet. Say hello.</Text>}
        {messages &&
          groupMessages(messages).map((group) => (
            <View key={group.messages[0].id} style={styles.group}>
              {group.day && <Text style={styles.day}>{dayLabel(group.day)}</Text>}
              <Text style={styles.sender}>
                {senderName(group.sentBy, currentUserId, nameOf)} <Text style={styles.meta}>{timeOf(group.messages[0].createdAt)}</Text>
              </Text>
              {group.messages.map((message) => {
                const mine = message.sentBy === currentUserId;
                const actionable = canPost && !message.deleted && (mine || moderates);
                return (
                  <Pressable key={message.id} disabled={!actionable} onLongPress={() => messageActions(message.id, mine, message.text)} accessibilityHint={actionable ? "Long-press to edit or delete" : undefined}>
                    <Text style={[styles.text, message.deleted && styles.deleted, currentUserId !== null && message.mentions.includes(currentUserId) && styles.mentionsMe]}>
                      {message.deleted ? "Message deleted" : message.text}
                      {message.editedAt && !message.deleted && <Text style={styles.meta}> (edited)</Text>}
                    </Text>
                    {message.report && !message.deleted && (
                      <View style={styles.report}>
                        <ManagerActions
                          actions={message.report.actions}
                          decides={canPost && message.report.askedBy === currentUserId}
                          askerName={nameOf(message.report.askedBy ?? "")}
                          onDecide={(choice, doIt) => void decideReport(message.id, choice, doIt)}
                        />
                        {message.report.undone ? (
                          <Text style={styles.meta}>Undone</Text>
                        ) : (
                          canPost && canUndoReport(message.report) && <Button label="Undo" onPress={() => void undoReport(message.id)} quiet />
                        )}
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
      </ScrollView>
      {(error ?? actionError) && <StatusMessage text={(error ?? actionError)!} error />}
      {canPost ? (
        <View style={styles.composer}>
          {editingId && <Button label="Cancel edit" onPress={cancelEdit} quiet />}
          <View style={styles.composerRow}>
            <TextField style={styles.box} multiline value={text} onChangeText={setText} placeholder={`Message ${title}. @name mentions someone.`} accessibilityLabel={`Message ${title}`} />
            <Button label={editingId ? "Save" : "Send"} onPress={() => void submit()} disabled={sending || !text.trim()} />
          </View>
        </View>
      ) : (
        <Text style={[styles.meta, styles.composer]}>Viewers read #general but don't post in it.</Text>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: "row", gap: spacing.lg },
  messages: { flex: 1 },
  messagesContent: { padding: spacing.lg, gap: spacing.md },
  group: { gap: spacing.xs },
  day: { ...type.label, color: colors.muted, textAlign: "center", marginVertical: spacing.sm },
  sender: { ...type.label, color: colors.text },
  text: { ...type.body, color: colors.text },
  deleted: { color: colors.muted, fontStyle: "italic" },
  mentionsMe: { backgroundColor: colors.surfaceSunk, borderRadius: radius, paddingHorizontal: spacing.xs },
  meta: { ...type.small, color: colors.muted },
  report: { marginTop: spacing.xs, padding: spacing.sm, borderRadius: radius, backgroundColor: colors.surfaceSunk, gap: 2 },
  aiSwitch: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  aiLabel: { ...type.small, fontWeight: "600", color: colors.text },
  aiNotice: { ...type.small, color: colors.text, padding: spacing.sm, borderRadius: radius, backgroundColor: colors.surfaceSunk, borderLeftWidth: 3, borderLeftColor: colors.signal },
  composer: { padding: spacing.md, gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  box: { flex: 1, maxHeight: 120 },
});

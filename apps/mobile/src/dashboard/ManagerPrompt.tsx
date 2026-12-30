import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerChoice, ManagerMessage } from "life-dashboard-shared-types";
import { DESK_SUGGESTIONS, MANAGER_SUGGESTIONS, isAnswering, shortDate } from "life-dashboard-task-rules";
import { messageOf } from "../errors";
import { ManagerActions } from "../ManagerActions";
import { Pill } from "../Pill";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, radiusPill, spacing, type } from "../theme";
import { Card } from "./Card";

// How often to look for the manager's reply while it's being written, as on the web.
const POLL_MS = 2000;

/** The desk whose manager it asks, and a line on what that manager reads (DESKS.md, The desk page). */
export interface PromptDesk {
  id: string;
  name: string;
  about: string;
}

/** A chat started elsewhere on the screen (a desk's gap check, Research it), to show here. */
export interface StartedChat {
  chat: ManagerChat;
  firstMessages: ManagerMessage[];
}

interface ManagerPromptProps {
  /** The space whose manager it asks: Home's manager on Home. */
  space: DriveSpace;
  kind: "home" | "workspace" | "project";
  /** Asks a desk's manager instead of the space's, with its past chats under it. */
  desk?: PromptDesk;
  started?: StartedChat | null;
  /** After changes are confirmed, and when a reply finishes. */
  onChanged: () => void;
}

/**
 * "Ask your manager" (BUDGETS.md, Dashboards): a box and suggested
 * questions. The reply, with Do it and Skip on anything it asks first,
 * shows under it, and follow-ups go to the same chat.
 */
export function ManagerPrompt({ space, kind, desk, started, onChanged }: ManagerPromptProps) {
  const { api } = useServices();
  const [text, setText] = useState("");
  const [chat, setChat] = useState<ManagerChat | null>(null);
  const [messages, setMessages] = useState<ManagerMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pastChats, setPastChats] = useState<ManagerChat[]>([]);
  const answering = isAnswering(messages);
  const wasAnswering = useRef(false);

  // A desk lists its own chats under the box.
  useEffect(() => {
    if (!desk || chat) return;
    api.listChats(space, desk.id).then(setPastChats, () => setPastChats([]));
  }, [api, space, desk?.id, chat]);

  // A chat the screen started opens here.
  useEffect(() => {
    if (!started) return;
    setChat(started.chat);
    setMessages(started.firstMessages);
  }, [started]);

  // The screen reloads once a reply is done: a gap check records its gaps as it answers.
  useEffect(() => {
    if (wasAnswering.current && !answering) onChanged();
    wasAnswering.current = answering;
  }, [answering]);

  useEffect(() => {
    if (!chat || !answering) return;
    const timer = setTimeout(async () => {
      try {
        const loaded = await api.listChatMessages(space, chat.id);
        setMessages(loaded);
      } catch (loadError) {
        setError(`Couldn't load the reply: ${messageOf(loadError)}`);
      }
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [api, space, chat, answering, messages]);

  async function attempt<T>(change: () => Promise<T>, failure: string): Promise<T | null> {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return null;
    }
  }

  async function ask(question: string) {
    if (!question.trim()) return;
    setSending(true);
    if (chat) {
      const added = await attempt(() => api.askManager(space, chat.id, { text: question }), "Couldn't send that");
      if (added) setMessages((all) => [...all, ...added]);
    } else {
      const begun = await attempt(() => api.startChat(space, { text: question, ...(desk && { deskId: desk.id }) }), "Couldn't ask");
      if (begun) {
        setChat(begun.chat);
        setMessages(begun.messages);
      }
    }
    setText("");
    setSending(false);
  }

  /** Do it or Skip on the changes a reply proposed (AI-MANAGER.md, Confirming changes). */
  async function decide(message: ManagerMessage, choice: ManagerChoice, doIt: boolean) {
    if (!chat) return;
    const updated = await attempt(() => api.decideManagerActions(space, chat.id, message.id, choice, doIt), doIt ? "Couldn't do it" : "Couldn't skip it");
    // Some may have been made before one was refused: show what's there now.
    const shown = updated ? [updated] : doIt ? await attempt(() => api.listChatMessages(space, chat.id), "Couldn't load the reply") : null;
    if (shown) setMessages((all) => all.map((each) => shown.find((fresh) => fresh.id === each.id) ?? each));
    if (doIt) onChanged();
  }

  function startOver() {
    setChat(null);
    setMessages([]);
  }

  async function openPast(past: ManagerChat) {
    const loaded = await attempt(() => api.listChatMessages(space, past.id), "Couldn't open that chat");
    if (!loaded) return;
    setChat(past);
    setMessages(loaded);
  }

  return (
    <Card title={desk ? `Ask the ${desk.name} manager` : "Ask your manager"} sub={desk?.about} link={chat ? { label: "New question", onPress: startOver } : undefined}>
      {messages.map((message) => (
        <View key={message.id} style={message.role === "user" ? styles.question : styles.reply}>
          {message.replyState === "queued" || message.replyState === "working" ? (
            <View style={styles.thinking}>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.muted}>{message.replyState === "queued" ? "Waiting for a reply…" : "Thinking…"}</Text>
            </View>
          ) : (
            <Text style={message.role === "user" ? styles.questionText : styles.replyText}>{message.replyState === "failed" ? "The manager couldn't answer. Try again." : message.text}</Text>
          )}
          {message.actions.length > 0 && !isAnswering([message]) && (
            // The person asked it themselves, so they confirm.
            <ManagerActions actions={message.actions} decides askerName="you" onDecide={(choice, doIt) => void decide(message, choice, doIt)} />
          )}
        </View>
      ))}
      <View style={styles.composer}>
        <TextField style={styles.field} accessibilityLabel="Ask your manager" placeholder={chat ? "Type a follow-up" : "Type a question, or paste in notes"} value={text} onChangeText={setText} multiline />
        <Pressable accessibilityRole="button" disabled={sending || !text.trim()} onPress={() => void ask(text)} style={({ pressed }) => [styles.ask, (sending || !text.trim()) && styles.dimmed, pressed && styles.dimmed]}>
          <Text style={styles.askLabel}>Ask</Text>
        </Pressable>
      </View>
      {!chat && (
        <View style={styles.choices}>
          {(desk ? DESK_SUGGESTIONS : MANAGER_SUGGESTIONS[kind]).map((suggestion) => (
            <Pill key={suggestion} label={suggestion} soft onPress={() => void ask(suggestion)} />
          ))}
        </View>
      )}
      {!chat && pastChats.length > 0 && (
        <View style={styles.past}>
          <Text style={styles.muted}>Past chats</Text>
          {pastChats.slice(0, 5).map((past) => (
            <Pressable key={past.id} accessibilityRole="link" onPress={() => void openPast(past)} style={styles.pastRow}>
              <Text style={styles.pastTitle} numberOfLines={1}>
                {past.title}
              </Text>
              <Text style={styles.muted}>{shortDate(past.lastMessageAt)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {error && <StatusMessage text={error} error />}
    </Card>
  );
}

const styles = StyleSheet.create({
  composer: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  // Stands out from the card it's on: a sunken box with a stronger border, tall enough to read as a place to type.
  field: { flex: 1, minHeight: 72, backgroundColor: colors.bg, borderColor: colors.muted, textAlignVertical: "top" },
  ask: { backgroundColor: colors.accent, borderRadius: radiusPill, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  askLabel: { ...type.label, fontSize: 15, color: colors.accentText },
  dimmed: { opacity: 0.6 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  question: { alignSelf: "flex-end", backgroundColor: colors.surfaceSunk, borderRadius: 12, padding: spacing.md, maxWidth: "85%" },
  questionText: { ...type.body, color: colors.text },
  reply: { gap: spacing.sm },
  replyText: { ...type.body, color: colors.text },
  thinking: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  muted: { ...type.small, color: colors.muted },
  past: { gap: spacing.xs },
  pastRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.xs },
  pastTitle: { ...type.body, color: colors.accent, textDecorationLine: "underline", flex: 1 },
});

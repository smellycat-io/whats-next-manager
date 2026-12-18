import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerMessage } from "life-dashboard-shared-types";
import { isAnswering, managerActionLabel } from "life-dashboard-task-rules";
import { messageOf } from "../errors";
import { Pill } from "../Pill";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, radiusPill, spacing, type } from "../theme";
import { Card } from "./Card";

// How often to look for the manager's reply while it's being written, as on the web.
const POLL_MS = 2000;

/** Two or three questions to start with, by kind of dashboard; the same as the web's. */
const SUGGESTIONS: Record<"home" | "workspace" | "project", string[]> = {
  home: ["What should I do first?", "Plan my next two weeks", "What did I miss yesterday?"],
  workspace: ["Who has too much this week?", "What is blocked?", "Draft a client update"],
  project: ["What is left before launch?", "What is blocked?", "Draft an update for the client"],
};

interface ManagerPromptProps {
  /** The space whose manager it asks: Home's manager on Home. */
  space: DriveSpace;
  kind: keyof typeof SUGGESTIONS;
  /** After the manager changes things. */
  onChanged: () => void;
}

/**
 * "Ask your manager" (BUDGETS.md, Dashboards): a box and suggested
 * questions. The reply, with Do it and Skip on anything it asks first,
 * shows under it, and follow-ups go to the same chat.
 */
export function ManagerPrompt({ space, kind, onChanged }: ManagerPromptProps) {
  const { api } = useServices();
  const [text, setText] = useState("");
  const [chat, setChat] = useState<ManagerChat | null>(null);
  const [messages, setMessages] = useState<ManagerMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answering = isAnswering(messages);

  useEffect(() => {
    if (!chat || !answering) return;
    const timer = setTimeout(async () => {
      try {
        const loaded = await api.listChatMessages(space, chat.id);
        setMessages(loaded);
        if (!isAnswering(loaded) && (loaded.at(-1)?.actions.length ?? 0) > 0) onChanged();
      } catch (loadError) {
        setError(`Couldn't load the reply: ${messageOf(loadError)}`);
      }
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [api, space, chat, answering, messages, onChanged]);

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
      const started = await attempt(() => api.startChat(space, { text: question }), "Couldn't ask");
      if (started) {
        setChat(started.chat);
        setMessages(started.messages);
      }
    }
    setText("");
    setSending(false);
  }

  async function decide(message: ManagerMessage, index: number, approve: boolean) {
    if (!chat) return;
    const updated = await attempt(
      () => (approve ? api.approveManagerAction(space, chat.id, message.id, index) : api.declineManagerAction(space, chat.id, message.id, index)),
      approve ? "Couldn't do it" : "Couldn't skip it",
    );
    if (!updated) return;
    setMessages((all) => all.map((each) => (each.id === updated.id ? updated : each)));
    if (approve) onChanged();
  }

  function startOver() {
    setChat(null);
    setMessages([]);
  }

  return (
    <Card title="Ask your manager" link={chat ? { label: "New question", onPress: startOver } : undefined}>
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
          {message.actions.map((action, index) => (
            <View key={index} style={styles.action}>
              <Text style={styles.muted}>
                {managerActionLabel(action)}
                {action.whereName ? ` · ${action.whereName}` : ""}
                {action.status === "declined" ? " · Skipped" : action.status === "undone" ? " · Undone" : ""}
              </Text>
              {action.status === "proposed" && action.approvable && (
                <View style={styles.choices}>
                  <Pill label="Do it" on onPress={() => void decide(message, index, true)} />
                  <Pill label="Skip" onPress={() => void decide(message, index, false)} />
                </View>
              )}
            </View>
          ))}
        </View>
      ))}
      <View style={styles.composer}>
        <TextField style={styles.field} accessibilityLabel="Ask your manager" placeholder={chat ? "Ask more" : "Ask, or drop in notes"} value={text} onChangeText={setText} multiline />
        <Pressable accessibilityRole="button" disabled={sending || !text.trim()} onPress={() => void ask(text)} style={({ pressed }) => [styles.ask, (sending || !text.trim()) && styles.dimmed, pressed && styles.dimmed]}>
          <Text style={styles.askLabel}>Ask</Text>
        </Pressable>
      </View>
      {!chat && (
        <View style={styles.choices}>
          {SUGGESTIONS[kind].map((suggestion) => (
            <Pill key={suggestion} label={suggestion} soft onPress={() => void ask(suggestion)} />
          ))}
        </View>
      )}
      {error && <StatusMessage text={error} error />}
    </Card>
  );
}

const styles = StyleSheet.create({
  composer: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  field: { flex: 1 },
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
  action: { gap: spacing.xs },
});

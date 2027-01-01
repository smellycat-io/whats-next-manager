import { useState } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import type { ProjectMember } from "life-dashboard-shared-types";
import { type DeadlineAnswer, clearDate, shortDate, toldAboutDeadline, weekdayDate } from "life-dashboard-task-rules";
import type { PendingMove } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { TextField } from "../TextField";
import { colors, radius, spacing, type } from "../theme";

interface DeadlinePopupProps {
  pending: PendingMove;
  people: ProjectMember[];
  moverId: string | null;
  onAnswer: (answer: DeadlineAnswer | null) => void;
}

/** The deadline pop-up, as on the web (LIST.md, Deadlines): nothing is saved until it's answered. */
export function DeadlinePopup({ pending, people, moverId, onAnswer }: DeadlinePopupProps) {
  const { task, placeLabel, question } = pending;
  const [dateText, setDateText] = useState(question.sprintEnd ?? "");
  const date = clearDate(dateText);
  return (
    <Modal visible animationType="slide" onRequestClose={() => onAnswer(null)}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            Change the deadline too?
          </Text>
          <Text style={styles.text}>
            {task.name} is due {shortDate(question.deadline)}. {placeLabel} {question.sprintEnd ? "starts after that" : "has no sprint"}.
          </Text>
          <TextField value={dateText} onChangeText={setDateText} accessibilityLabel="New deadline" placeholder="Jan 24 2027" autoCorrect={false} />
          {dateText.trim() !== "" && <Text style={styles.hint}>{date ? `Reads as ${weekdayDate(date)}` : "Type one full date, like Jan 24 2027."}</Text>}
          <Text style={styles.hint}>{toldAboutDeadline(task, people, moverId)}</Text>
          <Button label={date ? `Move it, due ${shortDate(date)}` : "Move it with a new deadline"} disabled={!date} onPress={() => date && onAnswer({ deadline: date })} />
          <Button label={`Move it, keep ${shortDate(question.deadline)}`} quiet onPress={() => onAnswer("keep")} />
          {!question.sprintEnd && <Button label="Move it, no deadline" quiet onPress={() => onAnswer("off")} />}
          <Button label="Don't move it" quiet onPress={() => onAnswer(null)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, padding: spacing.lg, backgroundColor: colors.bg },
  card: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius, backgroundColor: colors.surface },
  title: { ...type.label, color: colors.text },
  text: { ...type.body, color: colors.text },
  hint: { ...type.small, color: colors.muted },
});

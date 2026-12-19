import { Pressable, StyleSheet, Text, View } from "react-native";
import { type ProjectCard, whenDue } from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { Bar } from "../budget/Meter";
import { colors, DUE_TONES, radius, spacing, type } from "../theme";
import { Heading } from "../Heading";

/** Projects on Home and a Workspace, programs on a Project (BUDGETS.md, Dashboards); each opens its dashboard. */
export function ProjectCards({ title, cards, today, onOpen }: { title: "Projects" | "Programs"; cards: ProjectCard[]; today: string; onOpen: (space: ProjectCard["opens"]) => void }) {
  if (cards.length === 0) return null;
  return (
    <View style={styles.section}>
      <Heading level={2} style={styles.title}>
        {title}
      </Heading>
      {cards.map((card) => {
        const { done, total, overdue, nextDue } = card.progress;
        return (
          <Pressable key={card.key} accessibilityRole="button" onPress={() => onOpen(card.opens)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <View style={styles.top}>
              <View style={styles.names}>
                <Heading level={3} style={styles.name}>{card.name}</Heading>
                <Text style={styles.detail}>{card.detail}</Text>
              </View>
              {overdue > 0 && <Badge label={`${overdue} overdue`} tone={DUE_TONES.overdue} />}
            </View>
            <Bar fraction={total ? done / total : 0} />
            <Text style={styles.detail}>
              {done} of {total} done{"\n"}
              {nextDue ? `Next due ${whenDue(nextDue, today)}` : "Nothing due"}
              {"\n"}
              {card.openQuestions === 0 ? "No open questions" : `${card.openQuestions} open question${card.openQuestions === 1 ? "" : "s"}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  title: { ...type.heading, color: colors.text, paddingHorizontal: spacing.xs },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: spacing.lg, gap: spacing.sm },
  pressed: { backgroundColor: colors.surfaceSunk },
  top: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  names: { flex: 1 },
  name: { ...type.heading, color: colors.text },
  detail: { ...type.small, color: colors.muted },
});

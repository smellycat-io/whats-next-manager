import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { dayLabel, nextTask, sprintWeeks, type SprintList } from "life-dashboard-task-rules";
import { colors, radiusCard, radiusPill, spacing, type } from "../theme";
import { TextLink } from "../TextLink";
import { SwipeCard } from "./SwipeCard";
import { Heading } from "../Heading";

/** Rows shown in a week before "See N more". */
const SHOWN = 4;

interface SprintCardProps {
  lists: SprintList[];
  today: string;
  /** Where a task sits, after its date: "Household", "Harbor Studio site", a program. */
  contextOf: (task: Task) => string;
  onOpenTask: (taskId: string) => void;
  onComplete: (task: Task) => void;
}

/**
 * The two-week sprint (BUDGETS.md, Dashboards), swiping between Your
 * tasks, All tasks and each context. Your tasks starts with the Next card.
 */
export function SprintCard({ lists, today, ...rows }: SprintCardProps) {
  return (
    <SwipeCard
      what="Two-week sprint"
      pages={lists}
      keyOf={(list) => list.key}
      titleOf={(list) => list.label}
      renderPage={(list) => {
        const next = list.key === "yours" ? nextTask(list.tasks, today) : undefined;
        const rest = list.tasks.filter((task) => task !== next);
        return (
          <View style={styles.page}>
            {next && <NextCard task={next} detail={`Due today · ${rows.contextOf(next)}`} onOpen={() => rows.onOpenTask(next.id)} />}
            {list.tasks.length === 0 ? (
              <Text style={styles.empty}>Nothing due in the next two weeks.</Text>
            ) : list.byPriority ? (
              <>
                <SprintWeek label="Top priorities" tasks={rest} today={today} {...rows} />
                <Text style={styles.empty}>Nothing due in the next two weeks, so these are the top priorities.</Text>
              </>
            ) : (
              sprintWeeks(rest, today).map((week) => <SprintWeek key={week.label} label={week.label} tasks={week.tasks} today={today} {...rows} />)
            )}
          </View>
        );
      }}
    />
  );
}

/** The brand kit's Next card: evergreen, with the screen's one leaf button. */
function NextCard({ task, detail, onOpen }: { task: Task; detail: string; onOpen: () => void }) {
  return (
    <View style={styles.next}>
      <Text style={styles.nextLabel}>Next</Text>
      <Heading level={2} onBrand style={styles.nextName}>{task.name}</Heading>
      <Text style={styles.nextDetail}>{detail}</Text>
      <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.nextAction, pressed && styles.pressed]}>
        <Text style={styles.nextActionLabel}>Open task</Text>
      </Pressable>
    </View>
  );
}

function SprintWeek({ label, tasks, today, contextOf, onOpenTask, onComplete }: { label: string; tasks: Task[] } & Omit<SprintCardProps, "lists">) {
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, SHOWN);
  return (
    <View style={styles.week}>
      <Text style={styles.weekLabel}>{label}</Text>
      {tasks.length === 0 && <Text style={styles.empty}>Nothing due.</Text>}
      {shown.map((task) => {
        const when = task.deadline !== null ? dayLabel(task.deadline, today) : "No date";
        return (
          <View key={task.id} style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Mark "${task.name}" done`}
              hitSlop={spacing.sm}
              onPress={() => onComplete(task)}
              style={({ pressed }) => [styles.markDone, pressed && styles.markDonePressed]}
            />
            <Pressable accessibilityRole="button" onPress={() => onOpenTask(task.id)} style={styles.rowMain}>
              <Text style={styles.rowName}>{task.name}</Text>
              <Text style={[styles.rowDetail, when.startsWith("Overdue") && styles.overdue]}>
                {when} · {contextOf(task)}
              </Text>
            </Pressable>
          </View>
        );
      })}
      {tasks.length > SHOWN && <TextLink label={all ? "See fewer" : `See ${tasks.length - SHOWN} more`} onPress={() => setAll((open) => !open)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg },
  empty: { ...type.small, color: colors.muted },
  next: { backgroundColor: colors.brand, borderRadius: radiusCard, padding: spacing.lg, gap: spacing.xs },
  nextLabel: { ...type.label, color: colors.signal },
  nextName: { fontSize: 20, lineHeight: 25, fontWeight: "700", color: colors.brandText },
  nextDetail: { ...type.small, color: colors.brandMuted },
  nextAction: { marginTop: spacing.md, backgroundColor: colors.signal, borderRadius: radiusPill, paddingVertical: spacing.md, alignItems: "center" },
  nextActionLabel: { ...type.label, fontSize: 15, color: colors.signalText },
  pressed: { opacity: 0.8 },
  week: { gap: spacing.sm },
  weekLabel: { ...type.label, color: colors.text },
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, paddingVertical: spacing.xs },
  markDone: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.muted, marginTop: 2 },
  markDonePressed: { borderColor: colors.accent, backgroundColor: colors.accent },
  rowMain: { flex: 1 },
  rowName: { ...type.body, color: colors.text },
  rowDetail: { ...type.small, color: colors.muted },
  overdue: { color: colors.error },
});

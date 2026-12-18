import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { dayLabel, sprintDays, weekdayOf } from "life-dashboard-task-rules";
import { colors, radius, spacing, type } from "../theme";
import { Card } from "./Card";

/**
 * The calendar (BUDGETS.md, Dashboards): the sprint's 14 days, a ring on
 * days with tasks due. Picking a day lists it. Google Calendar isn't
 * built, so events have a marked place and no dots yet.
 */
export function CalendarCard({ tasks, today, onOpenTask }: { tasks: Task[]; today: string; onOpenTask: (taskId: string) => void }) {
  const [chosen, setChosen] = useState(today);
  const dueOn = (date: string) => tasks.filter((task) => !task.completed && task.deadline?.slice(0, 10) === date);
  const days = sprintDays(today);
  const due = dueOn(chosen);

  return (
    <Card title="Calendar">
      {[days.slice(0, 7), days.slice(7)].map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((date) => {
            const { weekday, day } = weekdayOf(date);
            const on = date === chosen;
            const hasDue = dueOn(date).length > 0;
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${dayLabel(date, today)}${hasDue ? ", tasks due" : ""}`}
                onPress={() => setChosen(date)}
                style={[styles.day, on && styles.dayOn]}
              >
                <Text style={[styles.weekday, on && styles.textOn]}>{weekday}</Text>
                <Text style={[styles.date, on && styles.textOn]}>{day}</Text>
                <View style={styles.marks}>{hasDue && <View style={[styles.ring, on && styles.ringOn]} />}</View>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={styles.key}>
        <View style={styles.dot} />
        <Text style={styles.keyText}>Event</Text>
        <View style={styles.ring} />
        <Text style={styles.keyText}>Task due</Text>
      </View>
      <Text style={styles.heading}>{dayLabel(chosen, today)}</Text>
      {due.map((task) => (
        <View key={task.id} style={styles.item}>
          <Text style={styles.when}>Due</Text>
          <Pressable accessibilityRole="button" onPress={() => onOpenTask(task.id)} style={styles.itemBox}>
            <Text style={styles.itemText}>{task.name}</Text>
          </Pressable>
        </View>
      ))}
      {due.length === 0 && <Text style={styles.keyText}>Nothing due.</Text>}
      <Text style={styles.slot}>Events show here once Google Calendar is connected.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: "row", justifyContent: "space-between" },
  day: { flex: 1, alignItems: "center", paddingVertical: spacing.xs, borderRadius: radius, gap: 1 },
  dayOn: { backgroundColor: colors.accent },
  weekday: { fontSize: 11, color: colors.muted },
  date: { ...type.heading, color: colors.text },
  textOn: { color: colors.accentText },
  marks: { height: 8, flexDirection: "row", gap: 2 },
  ring: { width: 7, height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: colors.accent },
  ringOn: { borderColor: colors.accentText },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  key: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  keyText: { ...type.small, color: colors.muted, marginRight: spacing.sm },
  heading: { ...type.label, color: colors.text },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  when: { ...type.small, color: colors.muted, width: 36 },
  itemBox: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  itemText: { ...type.small, color: colors.text },
  slot: { ...type.small, color: colors.muted, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, borderRadius: radius, padding: spacing.sm },
});

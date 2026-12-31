import { StyleSheet, Text, View } from "react-native";
import { type SprintPeriod, rangeLabel, weekdayDate } from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { colors, radius, spacing, type } from "../theme";
import { SprintGoalLine } from "./SprintGoalLine";

interface SprintRowProps {
  period: SprintPeriod;
  /** The sprint's goal; a planning week has none. */
  goal: string | null;
  /** The one today is in. */
  current: boolean;
  /** Given (Owners and Managers), a sprint's goal can be set here. */
  onSaveGoal?: (goal: string) => Promise<boolean>;
}

/** One sprint, or the planning week, in a quarter's list, as on the web (SPRINTS.md): its dates, planning day and goal. */
export function SprintRow({ period, goal, current, onSaveGoal }: SprintRowProps) {
  return (
    <View style={[styles.row, current && styles.current]} accessibilityState={{ selected: current }}>
      <View style={styles.when}>
        <Text style={styles.name}>{period.kind === "sprint" ? `Sprint ${period.number}` : "Planning week"}</Text>
        <Text style={styles.dates}>{rangeLabel(period.start, period.end)}</Text>
        {current && <Badge label="Now" />}
      </View>
      {period.kind === "sprint" ? (
        <>
          <Text style={styles.hint}>Planning day: {weekdayDate(period.start)}</Text>
          <SprintGoalLine goal={goal} onSave={onSaveGoal} />
        </>
      ) : (
        <Text style={styles.hint}>Plan the next quarter's sprints.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xs, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.surface },
  current: { borderColor: colors.accent, borderLeftWidth: 4 },
  when: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  name: { ...type.label, color: colors.text },
  dates: { ...type.small, color: colors.muted },
  hint: { ...type.small, color: colors.muted },
});

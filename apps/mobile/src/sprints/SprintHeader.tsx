import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type PlanningWeek, type Sprint, rangeLabel, weekdayDate } from "life-dashboard-task-rules";
import { colors, spacing, type } from "../theme";
import { SprintGoalLine } from "./SprintGoalLine";

interface SprintHeaderProps {
  sprint: Sprint;
  /** The planning week today is in, when the sprint shown is the one coming after it. */
  planning: PlanningWeek | null;
  goal: string | null;
  /** Given (Owners and Managers), the goal can be set here. */
  onSaveGoal?: (goal: string) => Promise<boolean>;
  /** More under it, such as the dashboard's task count. */
  children?: ReactNode;
}

/** One sprint's name, dates and goal, as on the web (SPRINTS.md): the sprint calendar and the Workspace dashboard share it. */
export function SprintHeader({ sprint, planning, goal, onSaveGoal, children }: SprintHeaderProps) {
  return (
    <View style={styles.header}>
      <Text style={styles.kicker}>
        {sprint.quarter.label} · Sprint {sprint.number}
      </Text>
      <Text style={styles.dates}>{rangeLabel(sprint.start, sprint.end)}</Text>
      {planning && (
        <Text style={styles.hint}>
          Planning week, {rangeLabel(planning.start, planning.end)}. This sprint starts {weekdayDate(sprint.start)}.
        </Text>
      )}
      <SprintGoalLine goal={goal} onSave={onSaveGoal} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  kicker: { ...type.label, color: colors.muted },
  dates: { ...type.heading, color: colors.text },
  hint: { ...type.small, color: colors.muted },
});

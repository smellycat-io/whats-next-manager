import { StyleSheet, Text, View } from "react-native";
import type { ManagerAction, ManagerChoice } from "life-dashboard-shared-types";
import { managerActionLabel, waitingCount } from "life-dashboard-task-rules";
import { Pill } from "./Pill";
import { colors, spacing, type } from "./theme";

interface ManagerActionsProps {
  actions: ManagerAction[];
  /** Whether the person looking asked for these, so they confirm them (AI-MANAGER.md, Confirming changes). */
  decides: boolean;
  /** Who does confirm them, for everyone else. */
  askerName: string;
  onDecide: (choice: ManagerChoice, doIt: boolean) => void;
}

/**
 * What the manager did and proposes, as on the web: each waiting change
 * with Do it and Skip for the person who asked, Do all when several wait,
 * and who it's waiting on for everyone else.
 */
export function ManagerActions({ actions, decides, askerName, onDecide }: ManagerActionsProps) {
  const waiting = waitingCount(actions);
  return (
    <View style={styles.list}>
      {actions.map((action, index) => (
        <View key={index} style={styles.action}>
          <Text style={[styles.line, (action.status === "undone" || action.status === "declined") && styles.struck]}>
            {managerActionLabel(action)}
            {action.whereName ? ` · ${action.whereName}` : ""}
            {action.status === "declined" ? " · Skipped" : action.status === "undone" ? " · Undone" : ""}
            {action.approvable && !decides ? ` · Waiting for ${askerName}'s OK` : ""}
          </Text>
          {action.approvable && decides && (
            <View style={styles.choices}>
              <Pill label="Do it" on onPress={() => onDecide({ index }, true)} />
              <Pill label="Skip" onPress={() => onDecide({ index }, false)} />
            </View>
          )}
        </View>
      ))}
      {decides && waiting > 1 && (
        <View style={styles.choices}>
          <Pill label={`Do all ${waiting}`} on onPress={() => onDecide({ all: true }, true)} />
          <Pill label="Skip all" onPress={() => onDecide({ all: true }, false)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  action: { gap: spacing.xs },
  line: { ...type.small, color: colors.text },
  struck: { color: colors.muted, textDecorationLine: "line-through" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});

import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { colors, radiusPill, spacing, type } from "./theme";

interface UndoMessageProps {
  /** The task just marked done, or null when there's nothing to undo. */
  task: Task | null;
  onUndo: () => void;
}

// Clear of the tab bar at the foot of the screen.
const ABOVE_TABS = 72;

/**
 * The short message with Undo that shows as soon as a task is marked done,
 * wherever that happened, as on the web (ARCHITECTURE.md, Done and Undo).
 * The main screen shows the one copy; useTasks decides when it goes.
 */
export function UndoMessage({ task, onUndo }: UndoMessageProps) {
  if (!task) return null;
  return (
    <View style={styles.message} accessibilityLiveRegion="polite">
      <Text style={styles.text} numberOfLines={1}>
        Done: <Text style={styles.name}>{task.name}</Text>
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Undo marking "${task.name}" done`} hitSlop={spacing.md} onPress={onUndo}>
        <Text style={styles.undo}>Undo</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  message: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    bottom: ABOVE_TABS,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radiusPill,
    backgroundColor: colors.brand,
  },
  text: { ...type.body, flex: 1, color: colors.brandText },
  name: { fontWeight: "600" },
  undo: { ...type.label, color: colors.signal },
});

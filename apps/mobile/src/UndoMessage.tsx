import { Pressable, StyleSheet, Text, View } from "react-native";
import type { UndoOffer } from "life-dashboard-task-rules";
import { colors, radiusPill, spacing, type } from "./theme";

interface UndoMessageProps {
  /** The change just made that can be taken back, or null when there's nothing to undo. */
  offer: UndoOffer | null;
  onUndo: () => void;
}

// Clear of the tab bar at the foot of the screen.
const ABOVE_TABS = 72;

/**
 * The short message with Undo that shows as soon as a task is marked done
 * or moved, wherever that happened, as on the web (ARCHITECTURE.md, Done and Undo).
 * The main screen shows the one copy; useTasks decides when it goes.
 */
export function UndoMessage({ offer, onUndo }: UndoMessageProps) {
  if (!offer) return null;
  const { task } = offer;
  return (
    <View style={styles.message} accessibilityLiveRegion="polite">
      <Text style={styles.text} numberOfLines={1}>
        {offer.text}
        {task && (
          <>
            : <Text style={styles.name}>{task.name}</Text>
          </>
        )}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={task ? `Undo: ${offer.text}, "${task.name}"` : `Undo: ${offer.text}`} hitSlop={spacing.md} onPress={onUndo}>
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

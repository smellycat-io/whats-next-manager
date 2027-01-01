import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Epic } from "life-dashboard-shared-types";
import { type EpicSummary, progressLabel } from "life-dashboard-task-rules";
import { colors, radius, spacing, type } from "../theme";
import { EpicNextLines, ProgressBar } from "./EpicHeader";

interface EpicRowProps {
  epic: Epic;
  summary: EpicSummary;
  onOpen: (epic: Epic) => void;
  /** On a List's Epics side (LIST.md, The Epics side): its owner, with a bar. */
  ownerName?: string;
}

/** One epic in a list, as on the web (EPICS.md): its name, "2 of 6 done", and the next step or what's waiting; it opens the epic. */
export function EpicRow({ epic, summary, onOpen, ownerName }: EpicRowProps) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(epic)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text style={styles.name}>{epic.name}</Text>
        <Text style={styles.count}>{progressLabel(summary.progress)}</Text>
      </View>
      {ownerName !== undefined && <ProgressBar summary={summary} />}
      <EpicNextLines summary={summary} />
      {ownerName !== undefined && <Text style={styles.count}>Owner: {ownerName}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xs, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.surface },
  pressed: { backgroundColor: colors.surfaceSunk },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: spacing.sm },
  name: { ...type.label, color: colors.text, flex: 1 },
  count: { ...type.small, color: colors.muted },
});

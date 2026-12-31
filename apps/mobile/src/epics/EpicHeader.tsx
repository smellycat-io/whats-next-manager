import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Epic } from "life-dashboard-shared-types";
import { type EpicSummary, progressLabel, waitingLabel } from "life-dashboard-task-rules";
import { colors, radius, spacing, type } from "../theme";

/** "Next: File the form" and "Waiting on Sam for Legal review", each only when there is one. */
export function EpicNextLines({ summary }: { summary: EpicSummary }) {
  return (
    <>
      {summary.next && <Text style={styles.line}>Next: {summary.next.name}</Text>}
      {summary.waiting && <Text style={styles.muted}>{waitingLabel(summary.waiting)}</Text>}
    </>
  );
}

interface EpicHeaderProps {
  epic: Epic;
  summary: EpicSummary;
  ownerName: string;
  /** Its Project's name, or null for one across the Workspace. */
  projectName: string | null;
  /** Its actions, such as Close epic. */
  children?: ReactNode;
}

/** An epic's screen header, as on the web (EPICS.md): its name, owner, Project and result, "2 of 6 done" with a bar, and what's next or waiting. */
export function EpicHeader({ epic, summary, ownerName, projectName, children }: EpicHeaderProps) {
  const { done, total } = summary.progress;
  return (
    <View style={styles.header}>
      <Text style={styles.kicker}>{epic.status === "Closed" ? "Closed epic" : "Epic"}</Text>
      <Text style={styles.title} accessibilityRole="header">
        {epic.name}
      </Text>
      <Text style={styles.muted}>
        Owner: {ownerName} · {projectName ?? "Across the Workspace"}
      </Text>
      {epic.description && <Text style={styles.line}>{epic.description}</Text>}
      <Text style={styles.line}>{progressLabel(summary.progress)}</Text>
      <View style={styles.bar} accessibilityLabel={progressLabel(summary.progress)}>
        <View style={[styles.fill, { width: `${total ? (done / total) * 100 : 0}%` }]} />
      </View>
      <EpicNextLines summary={summary} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  kicker: { ...type.label, color: colors.muted },
  title: { ...type.title, color: colors.text },
  line: { ...type.body, color: colors.text },
  muted: { ...type.small, color: colors.muted },
  bar: { height: 6, borderRadius: radius, backgroundColor: colors.surfaceSunk, overflow: "hidden" },
  fill: { height: 6, backgroundColor: colors.accent },
});

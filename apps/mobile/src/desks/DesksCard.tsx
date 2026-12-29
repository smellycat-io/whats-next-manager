import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Desk, DriveItem } from "life-dashboard-shared-types";
import { deskReports, openTasksLine, shortDate } from "life-dashboard-task-rules";
import { Card } from "../dashboard/Card";
import { Heading } from "../Heading";
import { colors, radius, spacing, type } from "../theme";

/**
 * A Workspace's or Project's desks (DESKS.md, Where desks show): each with
 * what it covers, its latest report and "3 open tasks · 1 open question";
 * each opens its desk. Desks are made on the web.
 */
export function DesksCard({ desks, documents, spaceName, onOpen }: { desks: Desk[]; documents: DriveItem[]; spaceName: string; onOpen: (desk: Desk) => void }) {
  if (desks.length === 0) return null;
  return (
    <Card title="Desks" sub={`Research, reports and drafts for ${spaceName}.`}>
      {desks.map((desk) => {
        const latest = deskReports(desk, documents)[0];
        return (
          <Pressable key={desk.id} accessibilityRole="button" onPress={() => onOpen(desk)} style={({ pressed }) => [styles.desk, pressed && styles.pressed]}>
            <Heading level={3} style={styles.name}>
              {desk.name}
            </Heading>
            {desk.covers ? (
              <Text style={styles.muted} numberOfLines={2}>
                {desk.covers}
              </Text>
            ) : null}
            <Text style={styles.report} numberOfLines={1}>
              {latest ? `${latest.name} · ${shortDate(latest.createdAt)}` : "No reports yet."}
            </Text>
            <Text style={styles.muted}>{openTasksLine(desk)}</Text>
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  desk: { borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: spacing.md, gap: spacing.xs },
  pressed: { backgroundColor: colors.surfaceSunk },
  name: { ...type.heading, color: colors.text },
  muted: { ...type.small, color: colors.muted },
  report: { ...type.small, color: colors.text, backgroundColor: colors.surfaceSunk, borderRadius: radius, padding: spacing.sm, overflow: "hidden" },
});

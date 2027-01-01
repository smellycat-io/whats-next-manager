import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { PriorityLevel } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { Button } from "../Button";
import { Card } from "../dashboard/Card";
import { Pill } from "../Pill";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import type { TasksState } from "../tasks/useTasks";
import { TextField } from "../TextField";
import { colors, radiusPill, spacing, type } from "../theme";
import { Heading } from "../Heading";

/**
 * The Priority Ladder screen, as on the web (BUDGETS.md, Dashboards: Edit
 * ladder): rename and reorder levels, and place each Workspace and project
 * on one. The places are the person's own.
 */
export function LadderScreen({ tasksState, onBack }: { tasksState: TasksState; onBack: () => void }) {
  const { api } = useServices();
  const { directory, refresh } = tasksState;
  const [levels, setLevels] = useState<PriorityLevel[]>(directory.levelsByUrgency());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setLevels(directory.levelsByUrgency()), [directory]);

  async function attempt(what: string, change: () => Promise<unknown>) {
    try {
      await change();
      setError(null);
    } catch (changeError) {
      setError(`Couldn't ${what}: ${messageOf(changeError)}`);
    }
    await refresh();
  }

  function move(index: number, by: -1 | 1) {
    const reordered = [...levels];
    [reordered[index], reordered[index + by]] = [reordered[index + by], reordered[index]];
    setLevels(reordered);
    void attempt("reorder the ladder", () => api.updatePriorityLevels(reordered.map((level, order) => ({ id: level.id, order }))));
  }

  // An Area always has a level (required), so it has no "No level" pill.
  const place = (label: string, value: string | null, choose: (levelId: string | null) => Promise<unknown>, required = false) => (
    <View key={label} style={styles.place}>
      <Text style={styles.placeName}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        {(required ? levels : [...levels, null]).map((level) => (
          <Pill key={level?.id ?? "none"} label={level?.name ?? "No level"} on={(level?.id ?? null) === value} onPress={() => void attempt("place it", () => choose(level?.id ?? null))} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Button label="‹ Back" onPress={onBack} quiet />
      <Heading level={1} style={styles.title}>
        Priority Ladder
      </Heading>
      <Text style={styles.small}>Most basic needs first. Tasks and spaces on a higher level come first everywhere.</Text>
      {error && <StatusMessage text={error} error />}
      <Card title="Levels">
        {levels.map((level, index) => (
          <View key={level.id} style={styles.level}>
            <Text style={styles.position}>{index + 1}</Text>
            <TextField
              style={styles.name}
              accessibilityLabel={`Level ${index + 1} name`}
              defaultValue={level.name}
              onEndEditing={(event) => {
                const name = event.nativeEvent.text.trim();
                if (name && name !== level.name) void attempt("rename the level", () => api.updatePriorityLevels([{ id: level.id, name }]));
              }}
            />
            <Arrow label={`Move ${level.name} up`} symbol="↑" disabled={index === 0} onPress={() => move(index, -1)} />
            <Arrow label={`Move ${level.name} down`} symbol="↓" disabled={index === levels.length - 1} onPress={() => move(index, 1)} />
          </View>
        ))}
      </Card>
      <Card title="Where your Areas, Workspaces and projects sit" sub="Only you see these. A project with no level of its own sits with its first Area.">
        {directory.areasByName().map((area) =>
          place(`${area.name} · Area`, area.defaultPriorityLevelId, (levelId) => api.updateArea(area.id, { defaultPriorityLevelId: levelId ?? area.defaultPriorityLevelId }), true),
        )}
        {directory.workspacesByName().map((workspace) => place(`${workspace.name} · Workspace`, workspace.priorityLevelId, (levelId) => api.setWorkspaceLevel(workspace.id, levelId)))}
        {directory.projectsByName().map((project) => place(`${project.name} · Project`, project.priorityLevelId, (levelId) => api.updateProject(project.id, { priorityLevelId: levelId })))}
      </Card>
    </ScrollView>
  );
}

function Arrow({ label, symbol, disabled, onPress }: { label: string; symbol: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={spacing.xs} style={[styles.arrow, disabled && styles.dimmed]}>
      <Text style={styles.arrowText}>{symbol}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  title: { ...type.display, color: colors.text },
  small: { ...type.small, color: colors.muted },
  level: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  position: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surfaceSunk, textAlign: "center", lineHeight: 24, fontSize: 13, color: colors.text, overflow: "hidden" },
  name: { flex: 1 },
  arrow: { width: 36, height: 36, borderRadius: radiusPill, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  arrowText: { fontSize: 16, color: colors.text },
  dimmed: { opacity: 0.35 },
  place: { gap: spacing.xs },
  placeName: { ...type.label, color: colors.text },
  pills: { gap: spacing.sm },
});

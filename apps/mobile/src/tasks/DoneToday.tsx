import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { doneToday, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { colors, spacing } from "../theme";
import { TaskRow } from "./TaskRow";

interface DoneTodayProps {
  /** Every loaded task. */
  tasks: Task[];
  /** Which of them this list shows. */
  show: (task: Task) => boolean;
  directory: TaskDirectory;
  onOpen: (taskId: string) => void;
  onRefresh: () => Promise<void>;
}

/** The Done today view, as on the web (ARCHITECTURE.md, Done and Undo): what was finished today, most recent first; pull down to reload. */
export function DoneToday({ tasks, show, directory, onOpen, onRefresh }: DoneTodayProps) {
  const [refreshing, setRefreshing] = useState(false);
  const waitingOn = waitingLookup(tasks);

  async function refresh() {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  }

  return (
    <FlatList
      data={doneToday(tasks.filter(show))}
      keyExtractor={(task) => task.id}
      renderItem={({ item }) => <TaskRow task={item} directory={directory} waiting={waitingOn(item)} onOpen={onOpen} />}
      ItemSeparatorComponent={Separator}
      ListEmptyComponent={<Text style={styles.empty}>Nothing marked done yet today.</Text>}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.accent]} />}
      contentContainerStyle={styles.content}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xl },
  separator: { height: spacing.sm },
  empty: { color: colors.muted, textAlign: "center", marginTop: spacing.xl },
});

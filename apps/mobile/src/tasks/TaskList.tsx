import { useState } from "react";
import { RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { groupByProject, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { colors, spacing } from "../theme";
import { TaskRow } from "./TaskRow";

interface TaskListProps {
  /** Every loaded task, so a waiting task can name what it waits on. */
  tasks: Task[];
  /** Which of them this list shows; all by default. */
  show?: (task: Task) => boolean;
  directory: TaskDirectory;
  onOpen: (taskId: string) => void;
  onComplete: (task: Task) => void;
  onRefresh: () => Promise<void>;
  /** Said when the list is empty; "Nothing open here." by default. */
  emptyText?: string;
}

/** Open tasks grouped by project, in Priority Ladder order; pull down to reload. */
export function TaskList({ tasks, show = () => true, directory, onOpen, onComplete, onRefresh, emptyText = "Nothing open here." }: TaskListProps) {
  const [refreshing, setRefreshing] = useState(false);
  const sections = groupByProject(
    tasks.filter((task) => !task.completed && show(task)),
    directory,
  ).map((group) => ({ title: group.name, data: group.tasks }));
  const waitingOn = waitingLookup(tasks);

  async function refresh() {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(task) => task.id}
      renderSectionHeader={({ section }) => <Text style={styles.heading}>{section.title}</Text>}
      renderItem={({ item }) => <TaskRow task={item} directory={directory} waiting={waitingOn(item)} onOpen={onOpen} onComplete={onComplete} />}
      ItemSeparatorComponent={Separator}
      ListEmptyComponent={<Text style={styles.empty}>{emptyText}</Text>}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.accent]} />}
      contentContainerStyle={styles.content}
      stickySectionHeadersEnabled={false}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  heading: { fontSize: 13, fontWeight: "600", color: colors.muted, textTransform: "uppercase", marginTop: spacing.lg, marginBottom: spacing.sm },
  separator: { height: spacing.sm },
  empty: { color: colors.muted, textAlign: "center", marginTop: spacing.xl },
});

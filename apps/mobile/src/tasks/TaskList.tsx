import { type ReactElement, useState } from "react";
import { RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { type DropTarget, groupByProject, type TaskDirectory, waitingLookup } from "life-dashboard-task-rules";
import { useDragReorder } from "../useDragReorder";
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
  /** The person's own order for this list, which beats the default one. */
  order?: readonly string[];
  /** Given, a long-pressed row drags to a new place within its project, and this saves it. */
  onReorder?: (taskId: string, target: DropTarget) => void;
  /** Under the list, such as what was done lately. */
  footer?: ReactElement;
}

/** Open tasks grouped by project, in Priority Ladder order; pull down to reload. */
export function TaskList({ tasks, show = () => true, directory, onOpen, onComplete, onRefresh, emptyText = "Nothing open here.", order, onReorder, footer }: TaskListProps) {
  const [refreshing, setRefreshing] = useState(false);
  const sections = groupByProject(
    tasks.filter((task) => !task.completed && show(task)),
    directory,
    order,
  ).map((group) => ({ title: group.name, data: group.tasks }));
  // A row moves within its own project's section: dropping it in another wouldn't move it there.
  const drag = useDragReorder({ sameZoneOnly: true, onDrop: (taskId, target) => onReorder?.(taskId, target) });
  const waitingOn = waitingLookup(tasks);

  async function refresh() {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  }

  return (
    <View style={styles.fill} {...drag.panHandlers}>
    <SectionList
      sections={sections}
      scrollEnabled={drag.dragging === null}
      keyExtractor={(task) => task.id}
      renderSectionHeader={({ section }) => <Text style={styles.heading}>{section.title}</Text>}
      renderItem={({ item, section }) => (
        <TaskRow task={item} directory={directory} waiting={waitingOn(item)} onOpen={onOpen} onComplete={onComplete} drag={onReorder && { hook: drag, zone: section.title }} />
      )}
      ItemSeparatorComponent={Separator}
      ListEmptyComponent={<Text style={styles.empty}>{emptyText}</Text>}
      ListFooterComponent={footer && <View style={styles.footer}>{footer}</View>}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.accent]} />}
      contentContainerStyle={styles.content}
      stickySectionHeadersEnabled={false}
    />
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  heading: { fontSize: 13, fontWeight: "600", color: colors.muted, textTransform: "uppercase", marginTop: spacing.lg, marginBottom: spacing.sm },
  separator: { height: spacing.sm },
  empty: { color: colors.muted, textAlign: "center", marginTop: spacing.xl },
  footer: { marginTop: spacing.lg },
});

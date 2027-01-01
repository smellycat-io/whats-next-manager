import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { TASK_STATUSES, type Task, type TaskStatus } from "life-dashboard-shared-types";
import { type DropTarget, recentlyDone, recentSince, sortForList, type TaskDirectory, waitingLookup, withManualOrder } from "life-dashboard-task-rules";
import { colors, radiusPill, spacing, type } from "../theme";
import { useDragReorder } from "../useDragReorder";
import { TaskRow } from "./TaskRow";

interface KanbanBoardProps {
  /** Every loaded task, so a waiting task can name what it waits on. */
  tasks: Task[];
  /** Which of them this board shows. */
  show: (task: Task) => boolean;
  directory: TaskDirectory;
  /** The person's own order for this list, which beats the default one. */
  order?: readonly string[];
  onOpen: (taskId: string) => void;
  onComplete: (task: Task) => void;
  /** A card dropped on another column: its status changes, its priority doesn't. */
  onMove: (task: Task, status: TaskStatus) => void;
  /** A card dropped next to another, or at a column's end, takes that place in the person's own order. */
  onReorder: (taskId: string, target: DropTarget) => void;
  /** A Workspace Project's sprint board, as on the web (LIST.md, Kanban): its cards in the team's order, no Backlog column, Done from the sprint's first day, and the sprint's backlog and open questions under it. */
  sprint?: {
    cards: Task[];
    doneSince: string;
    footer: ReactNode;
    /** A card dropped on another column of a sprint board: one save of status, place and spot; false for Done (LIST.md, Kanban). */
    onDropCard: (taskId: string, status: TaskStatus, target: DropTarget) => boolean;
  };
}

/**
 * The phone's Kanban (ARCHITECTURE.md, To-Dos view switcher): one status
 * column at a time, picked from its chips so it doesn't fight the swipe
 * between lists. Long-press a card to move it up or down its column, or
 * onto another column's chip to change its status. Done holds the last
 * two weeks' finished tasks, or this sprint's, as on the web.
 */
export function KanbanBoard({ tasks, show, directory, order, onOpen, onComplete, onMove, onReorder, sprint }: KanbanBoardProps) {
  const [column, setColumn] = useState<TaskStatus>("To Do");
  const statuses = sprint ? TASK_STATUSES.filter((status) => status !== "Backlog") : TASK_STATUSES;
  const shown = sprint ? sprint.cards.filter(show) : withManualOrder(sortForList(tasks.filter(show), directory), order);
  const done = recentlyDone(
    shown.filter((task) => task.status === "Done"),
    sprint?.doneSince ?? recentSince(),
  );
  const columnOf = (status: TaskStatus) => (status === "Done" ? done.recent : shown.filter((task) => task.status === status));
  const waitingOn = waitingLookup(tasks);
  const drag = useDragReorder({
    onDrop(taskId, target, zone) {
      const status = zone as TaskStatus;
      const task = tasks.find((each) => each.id === taskId);
      const last = columnOf(status).filter((each) => each.id !== taskId).at(-1);
      const spot = target ?? (last ? { after: last.id } : null);
      if (!task || task.status === status) return onReorder(taskId, spot);
      setColumn(status);
      // A sprint board saves the status, place and spot in one go; Done keeps no order.
      if (sprint) {
        if (!sprint.onDropCard(taskId, status, spot)) onMove(task, status);
      } else {
        onMove(task, status);
        if (status !== "Done") onReorder(taskId, spot);
      }
    },
  });

  return (
    <View style={styles.board} {...drag.panHandlers}>
      <View style={styles.chips} accessibilityRole="tablist">
        {statuses.map((status) => {
          const target = drag.target(null, status);
          const on = status === column;
          return (
            <View key={status} ref={target.ref} collapsable={false}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setColumn(status)}
                style={[styles.chip, on && styles.chipOn, target.over && styles.chipDrop]}
              >
                <Text style={[styles.chipLabel, on && styles.chipLabelOn]}>
                  {status} {columnOf(status).length}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      <ScrollView scrollEnabled={drag.dragging === null} contentContainerStyle={styles.column}>
        {columnOf(column).length === 0 && <Text style={styles.empty}>Nothing in {column}.</Text>}
        {columnOf(column).map((task) => (
          <TaskRow key={task.id} task={task} directory={directory} waiting={waitingOn(task)} onOpen={onOpen} onComplete={onComplete} drag={{ hook: drag, zone: column }} />
        ))}
        <Text style={styles.hint}>Long-press a card to move it up or down, or onto another column above. {sprint ? "Everyone sees the new order." : "Your order is yours alone."}</Text>
        {sprint?.footer}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  board: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  chip: { paddingVertical: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radiusPill, backgroundColor: colors.surfaceSunk, borderWidth: 2, borderColor: colors.surfaceSunk },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipDrop: { borderColor: colors.text },
  chipLabel: { ...type.label, color: colors.text },
  chipLabelOn: { color: colors.accentText },
  column: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  empty: { color: colors.muted, textAlign: "center", marginTop: spacing.lg },
  hint: { color: colors.muted, fontSize: 12, marginTop: spacing.md },
});

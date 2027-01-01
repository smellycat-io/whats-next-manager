import { type ReactNode, useContext } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { AGENT_STATE_LABELS, deskName, dueLabel, isWaiting, localToday, taskPeople, type TaskDirectory, type Waiting } from "life-dashboard-task-rules";
import { useDeskNames } from "life-dashboard-app-hooks";
import { Badge } from "../Badge";
import { AGENT_TONES, colors, DUE_TONES, QUESTION_TONE, radius, spacing, STATUS_TONES, WAITING_TONE } from "../theme";
import type { DragReorder } from "../useDragReorder";
import { OpenedTaskContext } from "./opened-task";
import { PersonChips } from "./PersonChips";

interface TaskRowProps {
  task: Task;
  directory: TaskDirectory;
  /** What it waits on before it can start; shown, and the row dimmed, until then. */
  waiting: Waiting;
  onOpen: (taskId: string) => void;
  /** Given, an open row's circle marks it done. */
  onComplete?: (task: Task) => void;
  /** From useDragReorder, where it can be dragged: long-press picks it up. */
  drag?: { hook: DragReorder; zone: string };
  /** A line under its name, such as where it rolled over from; amber, or an open question's own color. */
  note?: { tone: "amber" | "question"; label: string } | null;
  /** Buttons under it, such as an open question's answers or Reopen. */
  actions?: ReactNode;
  /** Leaves out its status, which a sprint's List shows only in This sprint (LIST.md). */
  hideStatus?: boolean;
}

/** One task in the list, like the web app's card; tapping it opens its details, its circle marks it done. */
export function TaskRow({ task, directory, waiting, onOpen, onComplete, drag, note, actions, hideStatus = false }: TaskRowProps) {
  const level = directory.priorityName(task);
  // Where it's filed, and the desk it's on: "MAF · Trust formation".
  const where = [directory.filedUnder(task), deskName(task, useDeskNames())].filter(Boolean).join(" · ");
  const people = taskPeople(task, directory);
  // The task you last opened stays marked, so you can carry on from it.
  const opened = useContext(OpenedTaskContext) === task.id;
  const doneSubtasks = task.subtasks.filter((subtask) => subtask.completed).length;
  const due = task.deadline ? dueLabel(task.deadline, localToday(), task.completed) : null;
  const target = drag?.hook.target(task.id, drag.zone);
  const lifted = drag?.hook.dragging === task.id;

  return (
    <View ref={target?.ref} collapsable={false} style={[target?.over === "before" && styles.dropBefore, target?.over === "after" && styles.dropAfter]}>
    <Pressable
      accessibilityRole="button"
      accessibilityHint={drag ? "Long-press and move to reorder" : undefined}
      onPress={() => onOpen(task.id)}
      onLongPress={drag ? () => drag.hook.start(task.id, drag.zone) : undefined}
      onPressOut={drag ? () => drag.hook.released() : undefined}
      accessibilityState={{ selected: opened }}
      style={({ pressed }) => [styles.row, opened && styles.opened, isWaiting(waiting) && styles.waiting, pressed && styles.pressed, lifted && styles.lifted]}
    >
      {onComplete && directory.canEdit(task) && !task.completed && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Mark "${task.name}" done`}
          hitSlop={spacing.md}
          onPress={() => onComplete(task)}
          style={({ pressed }) => [styles.complete, pressed && styles.completePressed]}
        />
      )}
      <View style={styles.body}>
        <Text style={styles.name}>{task.name}</Text>
        {note && <Text style={[styles.note, note.tone === "question" ? styles.questionNote : styles.amberNote]}>{note.label}</Text>}
        <View style={styles.badges}>
          {!hideStatus && <Badge label={task.status} tone={STATUS_TONES[task.status]} />}
          {due && <Badge label={due.label} tone={DUE_TONES[due.urgency]} />}
          {level && <Badge label={level} />}
          {task.importance !== null && <Badge label={`P${task.importance}`} />}
          {waiting.startsOn && <Badge label={`Starts ${waiting.startsOn}`} tone={WAITING_TONE} />}
          {waiting.blockers.length > 0 && (
            <Badge
              label={`Waiting on ${waiting.blockers.length === 1 ? waiting.blockers[0].name : `${waiting.blockers.length} tasks`}`}
              tone={WAITING_TONE}
            />
          )}
          {people && <PersonChips people={people} />}
          {task.subtasks.length > 0 && <Badge label={`${doneSubtasks}/${task.subtasks.length} subtasks`} />}
          {task.agentState && <Badge label={AGENT_STATE_LABELS[task.agentState]} tone={AGENT_TONES[task.agentState]} />}
        </View>
        {where ? <Text style={styles.where}>{where}</Text> : null}
        {actions}
      </View>
    </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  complete: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.muted, marginTop: 1 },
  completePressed: { borderColor: colors.accent, backgroundColor: colors.accent },
  body: { flex: 1, gap: spacing.xs },
  opened: { backgroundColor: colors.surfaceSunk, borderColor: colors.accent, borderLeftWidth: 3 },
  waiting: { opacity: 0.55 },
  // Picked up to drag, and where it will land: a line above or below a row.
  lifted: { opacity: 0.4 },
  dropBefore: { borderTopWidth: 3, borderTopColor: colors.accent },
  dropAfter: { borderBottomWidth: 3, borderBottomColor: colors.accent },
  pressed: { backgroundColor: colors.surfaceSunk },
  name: { fontSize: 16, color: colors.text },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  where: { fontSize: 12, color: colors.muted },
  note: { fontSize: 13, fontWeight: "600" },
  amberNote: { color: WAITING_TONE.color },
  questionNote: { color: QUESTION_TONE.color, fontWeight: "400" },
});

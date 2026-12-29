import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { AGENT_STATE_LABELS, deskName, dueLabel, isWaiting, localToday, type TaskDirectory, type Waiting } from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { useDeskNames } from "../desks/useDesksOf";
import { AGENT_TONES, ASSIGNEE_TONE, colors, DUE_TONES, NEUTRAL_TONE, radius, spacing, STATUS_TONES, WAITING_TONE } from "../theme";

interface TaskRowProps {
  task: Task;
  directory: TaskDirectory;
  /** What it waits on before it can start; shown, and the row dimmed, until then. */
  waiting: Waiting;
  onOpen: (taskId: string) => void;
  onComplete: (task: Task) => void;
}

/** One task in the list, like the web app's card; tapping it opens its details, its circle marks it done. */
export function TaskRow({ task, directory, waiting, onOpen, onComplete }: TaskRowProps) {
  const level = directory.priorityName(task);
  // Where it's filed, and the desk it's on: "MAF · Trust formation".
  const where = [directory.filedUnder(task), deskName(task, useDeskNames())].filter(Boolean).join(" · ");
  const assignee = directory.assigneeName(task);
  const doneSubtasks = task.subtasks.filter((subtask) => subtask.completed).length;
  const due = task.deadline ? dueLabel(task.deadline, localToday(), task.completed) : null;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(task.id)}
      style={({ pressed }) => [styles.row, isWaiting(waiting) && styles.waiting, pressed && styles.pressed]}
    >
      {directory.canEdit(task) && (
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
        <View style={styles.badges}>
          <Badge label={task.status} tone={STATUS_TONES[task.status]} />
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
          {assignee && <Badge label={assignee} tone={assignee === "Unassigned" ? NEUTRAL_TONE : ASSIGNEE_TONE} />}
          {task.subtasks.length > 0 && <Badge label={`${doneSubtasks}/${task.subtasks.length} subtasks`} />}
          {task.agentState && <Badge label={AGENT_STATE_LABELS[task.agentState]} tone={AGENT_TONES[task.agentState]} />}
        </View>
        {where ? <Text style={styles.where}>{where}</Text> : null}
      </View>
    </Pressable>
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
  waiting: { opacity: 0.55 },
  pressed: { backgroundColor: colors.surfaceSunk },
  name: { fontSize: 16, color: colors.text },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  where: { fontSize: 12, color: colors.muted },
});

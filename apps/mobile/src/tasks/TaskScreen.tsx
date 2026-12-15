import { useEffect, type ReactNode } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { TASK_STATUSES, type Task, type TaskInput } from "life-dashboard-shared-types";
import {
  AGENT_STATE_LABELS,
  hasActiveAgent,
  sortSubtasks,
  statusChange,
  type TaskDirectory,
  timeAgo,
  waitingLookup,
} from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { Button } from "../Button";
import { StatusMessage } from "../StatusMessage";
import { AGENT_TONES, colors, radius, spacing } from "../theme";
import { useTaskUpdates } from "./useTaskUpdates";

interface TaskScreenProps {
  task: Task;
  /** Every loaded task, to name the ones this one waits on. */
  tasks: Task[];
  directory: TaskDirectory;
  /** The to-dos' last failed load or save. */
  error: string | null;
  onUpdate: (fields: TaskInput) => void;
  onBack: () => void;
}

/** A task's details, its status to change, and its progress log from the dispatcher and agents. */
export function TaskScreen({ task, tasks, directory, error, onUpdate, onBack }: TaskScreenProps) {
  const sharedProject = directory.sharedProjectOf(task);
  const progress = useTaskUpdates(task.id, hasActiveAgent(task), sharedProject?.id);
  const waiting = waitingLookup(tasks)(task);
  const level = directory.priorityName(task);
  // A viewer sees a shared Project's tasks but can't change them.
  const readOnly = sharedProject?.role === "viewer";

  // Android's back button closes the task rather than the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.back}>
        <Button label="‹ To-dos" onPress={onBack} quiet />
      </View>
      <Text style={styles.name}>{task.name}</Text>
      {task.description && <Text style={styles.description}>{task.description}</Text>}
      {error && <StatusMessage text={error} error />}
      {readOnly && <StatusMessage text="You can see this project's tasks but not change them." />}

      <View style={styles.statuses}>
        {TASK_STATUSES.map((status) => (
          <Pressable
            key={status}
            accessibilityRole="radio"
            accessibilityState={{ selected: task.status === status, disabled: readOnly }}
            disabled={readOnly || task.status === status}
            onPress={() => onUpdate(statusChange(status))}
            style={[styles.status, task.status === status && styles.statusChosen]}
          >
            <Text style={[styles.statusLabel, task.status === status && styles.statusLabelChosen]}>{status}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.facts}>
        <Fact label="Filed under">{directory.filedUnder(task) || "Not sorted yet"}</Fact>
        {level && <Fact label="Ladder level">{level}</Fact>}
        {task.importance !== null && <Fact label="Priority">P{task.importance}</Fact>}
        {task.startDate && <Fact label="Starts">{task.startDate}</Fact>}
        {waiting.blockers.length > 0 && <Fact label="Waits on">{waiting.blockers.map((blocker) => blocker.name).join(", ")}</Fact>}
        {task.deadline && <Fact label="Deadline">{task.deadline.slice(0, 10)}</Fact>}
        {task.agentState && (
          <Fact label="Agent">
            <Badge label={AGENT_STATE_LABELS[task.agentState]} tone={AGENT_TONES[task.agentState]} />
            {task.agentClaimedBy && ` on ${task.agentClaimedBy}`}
            {task.agentHeartbeatAt && hasActiveAgent(task) && `, last seen ${timeAgo(task.agentHeartbeatAt)}`}
          </Fact>
        )}
      </View>

      {task.subtasks.length > 0 && (
        <>
          <Text style={styles.heading}>Subtasks</Text>
          {sortSubtasks(task.subtasks).map((subtask) => (
            <Text key={subtask.id} style={[styles.subtask, subtask.completed && styles.subtaskDone]}>
              {subtask.completed ? "✓" : "○"} {subtask.name}
              {!subtask.completed && <Text style={styles.muted}> · {subtask.status}</Text>}
            </Text>
          ))}
        </>
      )}

      <Text style={styles.heading}>Progress</Text>
      {progress.error && <StatusMessage text={progress.error} error />}
      {progress.updates.length === 0 && !progress.error && <Text style={styles.muted}>No progress yet.</Text>}
      {progress.updates.map((update) => (
        <View key={update.id} style={[styles.update, update.kind === "error" && styles.updateError]}>
          <Text style={styles.muted}>
            {update.kind !== "progress" && <Text style={styles.updateKind}>{update.kind === "result" ? "Result" : "Error"} · </Text>}
            {timeAgo(update.createdAt)}
          </Text>
          <Text style={styles.updateText}>{update.text}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  back: { alignItems: "flex-start" },
  name: { fontSize: 22, fontWeight: "700", color: colors.text },
  description: { fontSize: 15, color: colors.text },
  statuses: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  status: { borderColor: colors.border, borderWidth: 1, borderRadius: 999, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  statusChosen: { backgroundColor: colors.accent, borderColor: colors.accent },
  statusLabel: { color: colors.text },
  statusLabelChosen: { color: colors.accentText, fontWeight: "600" },
  facts: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius, padding: spacing.md, gap: spacing.sm },
  fact: { flexDirection: "row", gap: spacing.md },
  factLabel: { width: 96, color: colors.muted },
  factValue: { flex: 1, color: colors.text },
  heading: { fontSize: 13, fontWeight: "600", color: colors.muted, textTransform: "uppercase", marginTop: spacing.sm },
  subtask: { fontSize: 15, color: colors.text },
  subtaskDone: { color: colors.muted, textDecorationLine: "line-through" },
  muted: { color: colors.muted },
  update: { borderLeftColor: colors.border, borderLeftWidth: 3, paddingLeft: spacing.md, gap: 2 },
  updateError: { borderLeftColor: colors.error },
  updateKind: { fontWeight: "600" },
  updateText: { color: colors.text, fontSize: 15 },
});

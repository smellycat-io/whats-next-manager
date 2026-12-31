import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { TASK_STATUSES, type Task, type TaskInput } from "life-dashboard-shared-types";
import {
  AGENT_STATE_LABELS,
  TASK_UPDATE_LABELS,
  areaChoices,
  deskSpacesOfProject,
  hasActiveAgent,
  sortSubtasks,
  statusChange,
  type TaskDirectory,
  timeAgo,
  toggledArea,
  waitingLookup,
  taskPeople,
} from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { Button } from "../Button";
import { useDesksOf } from "../desks/useDesksOf";
import { EpicField } from "../epics/EpicField";
import { messageOf } from "../errors";
import { useServices } from "../services";
import { Pill } from "../Pill";
import { StatusMessage } from "../StatusMessage";
import { AGENT_TONES, colors, radius, spacing } from "../theme";
import { PersonChips } from "./PersonChips";
import { useTaskUpdates } from "./useTaskUpdates";
import { Heading } from "../Heading";

interface TaskScreenProps {
  task: Task;
  /** Every loaded task, to name the ones this one waits on. */
  tasks: Task[];
  directory: TaskDirectory;
  /** The to-dos' last failed load or save. */
  error: string | null;
  onUpdate: (fields: TaskInput) => void;
  /** Reloads the tasks after a change made here outside onUpdate, such as Undo on a logged change. */
  onRefresh: () => void;
  onBack: () => void;
}

/** A task's details, its status to change, and its progress log from the dispatcher and agents. */
export function TaskScreen({ task, tasks, directory, error, onUpdate, onRefresh, onBack }: TaskScreenProps) {
  const sharedProject = directory.sharedProjectOf(task);
  // The desks it can go on: its project's, and a shared project's Workspace's (DESKS.md).
  const desks = useDesksOf(deskSpacesOfProject(task.projectId, directory));
  const areas = areaChoices(task, directory);
  const progress = useTaskUpdates(task.id, hasActiveAgent(task), sharedProject?.id);
  const waiting = waitingLookup(tasks)(task);
  const level = directory.priorityName(task);
  const people = taskPeople(task, directory);
  const readOnly = !directory.canEdit(task);
  const { api } = useServices();
  const [undoError, setUndoError] = useState<string | null>(null);

  const logError = progress.error ?? undoError;
  // A change of its epic adds an entry to its log (EPICS.md), so the log is read again once the task has it.
  const loggedEpicId = useRef(task.epicId);
  const reloadLog = progress.reload;
  useEffect(() => {
    if (loggedEpicId.current === task.epicId) return;
    loggedEpicId.current = task.epicId;
    reloadLog();
  }, [task.epicId, reloadLog]);

  async function undoChange(updateId: string) {
    try {
      await api.undoTaskChange(task.id, updateId, sharedProject?.id);
      setUndoError(null);
      progress.reload();
      onRefresh();
    } catch (undoFailure) {
      setUndoError(`Couldn't undo that: ${messageOf(undoFailure)}`);
    }
  }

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
      <Heading level={1} style={styles.name}>{task.name}</Heading>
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
        {areas.length > 0 && (
          <View style={styles.fact}>
            <Text style={styles.factLabel}>Areas</Text>
            <View style={styles.deskChoices}>
              {/* Its project's Area comes with the project; the rest add to it (AREAS.md, Tasks). */}
              {areas.map((area) => (
                <Pill key={area.id} label={area.from ? `${area.name} · with ${area.from}` : area.name} on={area.on} onPress={() => area.from === null && onUpdate(toggledArea(task, area.id))} />
              ))}
            </View>
          </View>
        )}
        {desks.length > 0 &&
          (readOnly ? (
            <Fact label="Desk">{desks.find((desk) => desk.id === task.deskId)?.name ?? "No desk"}</Fact>
          ) : (
            <View style={styles.fact}>
              <Text style={styles.factLabel}>Desk</Text>
              <View style={styles.deskChoices}>
                {[{ id: null, name: "No desk" }, ...desks].map((desk) => (
                  <Pill key={desk.id ?? "none"} label={desk.name} on={(task.deskId ?? null) === desk.id} onPress={() => onUpdate({ deskId: desk.id })} />
                ))}
              </View>
            </View>
          ))}
        {sharedProject?.workspaceId && <EpicField task={task} workspaceId={sharedProject.workspaceId} readOnly={readOnly} onChange={(epicId) => onUpdate({ epicId })} />}
        {people && (
          <View style={styles.fact}>
            <Text style={styles.factLabel}>Lead and Involved</Text>
            <PersonChips people={people} />
          </View>
        )}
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
      {logError && <StatusMessage text={logError} error />}
      {progress.updates.length === 0 && !progress.error && <Text style={styles.muted}>No progress yet.</Text>}
      {progress.updates.map((update) => (
        <View key={update.id} style={[styles.update, update.kind === "error" && styles.updateError]}>
          <Text style={styles.muted}>
            {update.kind !== "progress" && <Text style={styles.updateKind}>{TASK_UPDATE_LABELS[update.kind]} · </Text>}
            {timeAgo(update.createdAt)}
          </Text>
          <Text style={styles.updateText}>
            {update.text}
            {update.change?.undone && <Text style={styles.muted}> · Undone</Text>}
          </Text>
          {update.change && !update.change.undone && !readOnly && <Button label="Undo" onPress={() => void undoChange(update.id)} quiet />}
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
  deskChoices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, flex: 1 },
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

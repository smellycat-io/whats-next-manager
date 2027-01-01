import { useEffect } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import { can } from "life-dashboard-shared-types";
import { deskTaskProjects, epicSummary, epicTasks, memberName, placeTask, statusChange, waitingLookup } from "life-dashboard-task-rules";
import { useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { Card } from "../dashboard/Card";
import { StatusMessage } from "../StatusMessage";
import { QuickAddTask } from "../tasks/QuickAddTask";
import { TaskRow } from "../tasks/TaskRow";
import type { TasksState } from "../tasks/useTasks";
import { colors, spacing, type } from "../theme";
import { useDragReorder } from "../useDragReorder";
import { EpicHeader } from "./EpicHeader";
import { useServices } from "../services";

interface EpicScreenProps {
  workspaceId: string;
  epicId: string;
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
  onBack: () => void;
}

/**
 * An epic on the phone, as on the web (EPICS.md): where it stands, its
 * tasks in the shared order (long-press to move one, for Owners and
 * Managers), Add a task straight into it, and Close epic. Its settings
 * and deleting it are on the web.
 */
export function EpicScreen({ workspaceId, epicId, tasksState, onOpenTask, onBack }: EpicScreenProps) {
  const { api } = useServices();
  const { allTasks, directory, updateTask } = tasksState;
  const { epics, error, update, saveTaskOrder } = useEpics(api, workspaceId);
  const people = useWorkspacePeople(api, workspaceId);
  const epic = epics?.find((each) => each.id === epicId);
  const tasks = epic ? epicTasks(epic, allTasks) : [];
  const workspace = directory.workspace(workspaceId);
  const canEdit = workspace !== undefined && can(workspace.role, "epics", "edit");
  const reorderable = canEdit && epic?.status === "Open";
  const drag = useDragReorder({ onDrop: (taskId, target) => void saveTaskOrder(epicId, placeTask(tasks.map((task) => task.id), taskId, target)) });

  // Android's back button goes back from the epic rather than closing the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  const back = <Button label="‹ Back" onPress={onBack} quiet />;
  if (!epic) {
    return (
      <View style={styles.content}>
        {back}
        <Text style={styles.muted}>{error ?? (epics === null ? "Loading…" : "This epic isn't here any more.")}</Text>
      </View>
    );
  }

  const summary = epicSummary(epic, tasks, allTasks, directory);
  const owner = people.find((person) => person.userId === epic.ownerUserId);
  const open = epic.status === "Open";
  const waitingOn = waitingLookup(allTasks);
  // Into its Project, or for one across the Workspace, any of its Projects the person can add tasks to.
  const choices = deskTaskProjects({ kind: "workspace", id: workspaceId }, directory).filter((each) => !epic.projectId || each.id === epic.projectId);

  return (
    <View style={styles.fill} {...drag.panHandlers}>
      <ScrollView contentContainerStyle={styles.content} scrollEnabled={drag.dragging === null}>
        {back}
        <EpicHeader epic={epic} summary={summary} ownerName={owner ? memberName(owner) : "Someone"} projectName={epic.projectId ? (directory.project(epic.projectId)?.name ?? null) : null}>
          {summary.canClose && <Text style={styles.suggest}>Every task is done.{canEdit ? " Close the epic?" : " An Owner or Manager can close it."}</Text>}
          {canEdit && <Button label={open ? "Close epic" : "Reopen"} onPress={() => void update(epic.id, { status: open ? "Closed" : "Open" })} quiet={!summary.canClose} />}
        </EpicHeader>
        {error && <StatusMessage text={error} error />}
        <Card title="Tasks" sub={reorderable && tasks.length > 1 ? "Long-press a task to move it; everyone sees the same order." : undefined}>
          {tasks.length === 0 && <Text style={styles.muted}>No tasks yet. Add one here, or pick this epic in a task's details.</Text>}
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              directory={directory}
              waiting={waitingOn(task)}
              onOpen={onOpenTask}
              onComplete={(done) => void updateTask(done, statusChange("Done"))}
              drag={reorderable ? { hook: drag, zone: "epic" } : undefined}
            />
          ))}
          {open && <QuickAddTask choices={choices} fields={{ epicId: epic.id }} placeholder="What's a step toward this?" tasksState={tasksState} />}
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  muted: { ...type.small, color: colors.muted },
  suggest: { ...type.label, color: colors.text },
});

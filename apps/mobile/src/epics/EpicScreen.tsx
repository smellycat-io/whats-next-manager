import { useEffect, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, View } from "react-native";
import { can } from "life-dashboard-shared-types";
import { commentAuthor, deskTaskProjects, epicSummary, epicTasks, memberName, placeTask, statusChange, timeAgo, waitingLookup, WORDS } from "life-dashboard-task-rules";
import { type EpicComments, useEpicComments, useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
import { messageOf } from "life-dashboard-api-client";
import { TextField } from "../TextField";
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
  currentUserId: string | null;
}

/**
 * An epic on the phone, as on the web (EPICS.md): where it stands, its
 * tasks in the shared order (long-press to move one, for Owners and
 * Managers), Add a task straight into it, and Close epic. One turned from
 * a task has that task's comments, and Make it a task again. Its settings
 * and deleting it are on the web.
 */
export function EpicScreen({ workspaceId, epicId, tasksState, onOpenTask, onBack, currentUserId }: EpicScreenProps) {
  const { api } = useServices();
  const { allTasks, directory, updateTask } = tasksState;
  const { epics, error, update, saveTaskOrder, backToTask } = useEpics(api, workspaceId);
  const people = useWorkspacePeople(api, workspaceId);
  const epic = epics?.find((each) => each.id === epicId);
  const comments = useEpicComments(api, epic ?? null);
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
        <Text style={styles.muted}>{error ?? (epics === null ? "Loading…" : `This ${WORDS.epic} isn't here any more.`)}</Text>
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
          {summary.canClose && <Text style={styles.suggest}>Every task is done.{canEdit ? ` Close the ${WORDS.epic}?` : " An Owner or Manager can close it."}</Text>}
          {canEdit && <Button label={open ? `Close ${WORDS.epic}` : "Reopen"} onPress={() => void update(epic.id, { status: open ? "Closed" : "Open" })} quiet={!summary.canClose} />}
          {canEdit && epic.fromTaskId && (
            <Button
              label="Make it a task again"
              quiet
              onPress={() =>
                void backToTask(epic.id, "again").then(async (task) => {
                  if (!task) return;
                  await tasksState.refresh();
                  onBack();
                  onOpenTask(task.id);
                })
              }
            />
          )}
        </EpicHeader>
        {error && <StatusMessage text={error} error />}
        <Card title="Tasks" sub={reorderable && tasks.length > 1 ? "Long-press a task to move it; everyone sees the same order." : undefined}>
          {tasks.length === 0 && <Text style={styles.muted}>No tasks yet. Add one here, or pick this {WORDS.epic} in a task&apos;s details.</Text>}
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
        {comments && <CommentsCard comments={comments} authorOf={(actorUserId) => commentAuthor(actorUserId, currentUserId, people)} />}
      </ScrollView>
    </View>
  );
}

/** The comments of the task the epic was turned from: read them, and add one. */
function CommentsCard({ comments, authorOf }: { comments: EpicComments; authorOf: (actorUserId: string) => string }) {
  const [draft, setDraft] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  async function add() {
    try {
      await comments.add(draft);
      setDraft("");
      setAddError(null);
      comments.reload();
    } catch (failure) {
      setAddError(`Couldn't add the comment: ${messageOf(failure)}`);
    }
  }
  return (
    <Card title="Comments">
      {comments.comments.length === 0 && <Text style={styles.muted}>No comments yet.</Text>}
      {comments.comments.map((comment) => (
        <View key={comment.id} style={styles.comment}>
          <Text style={styles.muted}>
            {authorOf(comment.actorUserId)} · {timeAgo(comment.createdAt)}
          </Text>
          <Text style={styles.text}>{comment.text}</Text>
        </View>
      ))}
      <TextField accessibilityLabel="Add a comment" placeholder="Add a comment · @name tells them" value={draft} onChangeText={setDraft} multiline maxLength={4000} />
      <Button label="Comment" onPress={() => void add()} disabled={!draft.trim()} />
      {(addError ?? comments.error) && <StatusMessage text={(addError ?? comments.error)!} error />}
    </Card>
  );
}

const styles = StyleSheet.create({
  comment: { gap: spacing.xs },
  text: { ...type.body, color: colors.text },
  fill: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  muted: { ...type.small, color: colors.muted },
  suggest: { ...type.label, color: colors.text },
});

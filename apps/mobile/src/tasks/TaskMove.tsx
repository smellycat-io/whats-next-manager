import { StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "life-dashboard-task-rules";
import { useSprintPlaces } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { colors, spacing, type } from "../theme";
import { DeadlinePopup } from "./DeadlinePopup";
import { useMoveSetup } from "./moveSetup";

/**
 * Move on the task's screen (LIST.md, Moving a task): what a drag does on
 * the List, without dragging. Up, Down, and every other sprint or backlog
 * the List shows. Only a Workspace Project's open task, for whoever can
 * edit its tasks.
 */
export function TaskMove({ task, tasks, directory }: { task: Task; tasks: Task[]; directory: TaskDirectory }) {
  const { api } = useServices();
  const setup = useMoveSetup();
  const project = directory.sharedProjectOf(task);
  const workspace = project?.workspaceId ? directory.workspace(project.workspaceId) : undefined;
  const places = useSprintPlaces(
    api,
    project,
    workspace,
    tasks.filter((each) => each.projectId === task.projectId),
    () => true,
    setup,
  );
  if (!places || !project || task.completed || !directory.canEdit(task)) return null;
  return (
    <View style={styles.move}>
      <Text style={styles.label}>Move</Text>
      <View style={styles.buttons}>
        <Button label="Up" quiet onPress={() => places.step(task.id, "up")} />
        <Button label="Down" quiet onPress={() => places.step(task.id, "down")} />
        {places.choices
          .filter((choice) => choice.place !== task.place)
          .map((choice) => (
            <Button key={choice.place} label={choice.label} quiet onPress={() => places.move(task.id, choice.place, null)} />
          ))}
      </View>
      {places.error && <StatusMessage text={places.error} error />}
      {places.pending && <DeadlinePopup pending={places.pending} people={directory.membersOf(project.id)} moverId={setup.moverId} onAnswer={places.answer} />}
    </View>
  );
}

const styles = StyleSheet.create({
  move: { gap: spacing.sm },
  label: { ...type.label, color: colors.text },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});

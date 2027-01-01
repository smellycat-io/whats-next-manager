import { StyleSheet, Text } from "react-native";
import type { Task, Workspace } from "life-dashboard-shared-types";
import { currentSprint, inSprint, localToday, sprintAnchorOf } from "life-dashboard-task-rules";
import { useSprintGoals } from "life-dashboard-app-hooks";
import { SprintHeader } from "../sprints/SprintHeader";
import { colors, type } from "../theme";
import { Card } from "./Card";
import { useServices } from "../services";

interface CurrentSprintCardProps {
  workspace: Workspace;
  /** The Workspace's tasks. */
  tasks: Task[];
  onOpenSprints: () => void;
}

/** A Workspace dashboard's current sprint, as on the web (SPRINTS.md): its dates, goal and how many tasks are in it, opening the sprint calendar. */
export function CurrentSprintCard({ workspace, tasks, onOpenSprints }: CurrentSprintCardProps) {
  const { api } = useServices();
  const { sprint, planning } = currentSprint(sprintAnchorOf(workspace), localToday());
  const { goals } = useSprintGoals(api, workspace.id, sprint.start, sprint.start);
  const count = inSprint(tasks, sprint).length;
  return (
    <Card title="This sprint" link={{ label: "Open sprint calendar", onPress: onOpenSprints }}>
      <SprintHeader sprint={sprint} planning={planning} goal={goals.get(sprint.start) ?? null}>
        <Text style={styles.count}>
          {count} {count === 1 ? "task" : "tasks"} in it
        </Text>
      </SprintHeader>
    </Card>
  );
}

const styles = StyleSheet.create({
  count: { ...type.small, color: colors.muted },
});

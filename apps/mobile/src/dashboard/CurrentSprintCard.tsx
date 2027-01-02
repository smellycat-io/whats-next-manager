import { StyleSheet, Text } from "react-native";
import type { Task, Workspace } from "life-dashboard-shared-types";
import { currentSprint, inSprint, localToday, sprintAnchorOf } from "life-dashboard-task-rules";
import { useProjectSprints, useSprintGoals } from "life-dashboard-app-hooks";
import { ProjectGoals } from "../sprints/ProjectGoals";
import { SprintHeader } from "../sprints/SprintHeader";
import { colors, type } from "../theme";
import { Card } from "./Card";
import { useServices } from "../services";
import { SprintInfo } from "../sprints/SprintInfo";

interface CurrentSprintCardProps {
  workspace: Workspace;
  /** Its Projects, by name, each with its own goal. */
  projects: { id: string; name: string }[];
  /** The Workspace's tasks. */
  tasks: Task[];
  onOpenSprints: () => void;
}

/** A Workspace dashboard's current sprint, as on the web (SPRINTS.md): its dates, each Project's goal and how many tasks are in it, opening the sprint calendar. */
export function CurrentSprintCard({ workspace, projects, tasks, onOpenSprints }: CurrentSprintCardProps) {
  const { api } = useServices();
  const { sprint, planning } = currentSprint(sprintAnchorOf(workspace), localToday());
  const { goals } = useSprintGoals(api, workspace.id, sprint.start, sprint.start);
  const projectSprints = useProjectSprints(api, projects.map((project) => project.id), sprint.start, sprint.start);
  const count = inSprint(tasks, sprint).length;
  return (
    <Card title="This sprint" link={{ label: "Open sprint calendar", onPress: onOpenSprints }} right={<SprintInfo sprint={sprint} />}>
      <SprintHeader sprint={sprint} planning={planning} goal={goals.get(sprint.start) ?? null}>
        <ProjectGoals projects={projects} sprints={projectSprints.sprints} startDate={sprint.start} />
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

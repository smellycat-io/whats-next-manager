import { StyleSheet, Text, View } from "react-native";
import { NO_SPRINT_GOAL } from "life-dashboard-task-rules";
import { type ProjectSprints, projectGoal } from "life-dashboard-app-hooks";
import { colors, spacing, type } from "../theme";

interface ProjectGoalsProps {
  /** The Workspace's Projects, by name. */
  projects: { id: string; name: string }[];
  sprints: ProjectSprints["sprints"];
  startDate: string;
}

/** Each Project's goal for one sprint, or "Not picked yet", as on the web (LIST.md, Who plans what); set on the Project's List. */
export function ProjectGoals({ projects, sprints, startDate }: ProjectGoalsProps) {
  if (projects.length === 0) return null;
  return (
    <View style={styles.goals} accessibilityLabel="Project goals">
      {projects.map((project) => {
        const goal = projectGoal(sprints, project.id, startDate);
        return (
          <Text key={project.id} style={styles.goal}>
            <Text style={styles.name}>{project.name}: </Text>
            {goal ?? <Text style={styles.none}>{NO_SPRINT_GOAL}</Text>}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  goals: { gap: spacing.xs },
  goal: { ...type.body, color: colors.text },
  name: { fontWeight: "600" },
  none: { color: colors.muted, fontStyle: "italic" },
});

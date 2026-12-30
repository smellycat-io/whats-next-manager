import { StyleSheet, View } from "react-native";
import type { TaskPerson } from "life-dashboard-task-rules";
import { Badge } from "../Badge";
import { ASSIGNEE_TONE, NEUTRAL_TONE, spacing } from "../theme";

/**
 * A task's people as chips (COLLABORATION.md, Task people), from
 * taskPeople: the Lead first, marked, then those Involved. The one
 * component for list rows and the task screen.
 */
export function PersonChips({ people }: { people: TaskPerson[] }) {
  return (
    <View style={styles.chips}>
      {people.map((person) => (
        <Badge
          key={person.userId || "no-lead"}
          label={person.lead && person.userId ? `Lead · ${person.name}` : person.name}
          tone={person.lead && person.userId ? ASSIGNEE_TONE : NEUTRAL_TONE}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
});

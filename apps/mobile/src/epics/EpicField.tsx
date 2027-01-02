import { StyleSheet, Text, View } from "react-native";
import type { Task } from "life-dashboard-shared-types";
import { epicChoices, WORDS, capitalized } from "life-dashboard-task-rules";
import { useEpics } from "life-dashboard-app-hooks";
import { Pill } from "../Pill";
import { colors, spacing } from "../theme";
import { useServices } from "../services";

interface EpicFieldProps {
  task: Task;
  /** The Workspace of the task's Project. */
  workspaceId: string;
  readOnly: boolean;
  onChange: (epicId: string | null) => void;
}

/** A task's Epic in its details, as on the web (EPICS.md): its Workspace's open epics, of its Project or of none, and No epic. Nothing when there are none. */
export function EpicField({ task, workspaceId, readOnly, onChange }: EpicFieldProps) {
  const { api } = useServices();
  const choices = epicChoices(useEpics(api, workspaceId).epics ?? [], task);
  if (choices.length === 0) return null;
  const current = choices.find((epic) => epic.id === task.epicId);
  return (
    <View style={styles.fact}>
      <Text style={styles.label}>{capitalized(WORDS.epic)}</Text>
      {readOnly ? (
        <Text style={styles.value}>{current?.name ?? `No ${WORDS.epic}`}</Text>
      ) : (
        <View style={styles.choices}>
          {[{ id: null, name: `No ${WORDS.epic}` }, ...choices].map((epic) => (
            <Pill key={epic.id ?? "none"} label={epic.name} on={(task.epicId ?? null) === epic.id} onPress={() => onChange(epic.id)} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // As the task screen's other facts.
  fact: { flexDirection: "row", gap: spacing.md },
  label: { width: 96, color: colors.muted },
  value: { color: colors.text, flex: 1 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, flex: 1 },
});

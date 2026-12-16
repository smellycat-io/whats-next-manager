import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { CONFIRM_FILING, moveTargets, moveTo, type TaskDirectory, tasksToCheck } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { colors, radius, spacing, WAITING_TONE } from "../theme";

interface FilingCheckProps {
  tasks: Task[];
  directory: TaskDirectory;
  onUpdate: (task: Task, fields: TaskInput) => void;
}

/**
 * "Did I file this right?": one of the dispatcher's guesses at a time,
 * to confirm or move. Either answer teaches it (AGENT-WORKERS.md).
 */
export function FilingCheck({ tasks, directory, onUpdate }: FilingCheckProps) {
  const [moving, setMoving] = useState(false);
  const toCheck = tasksToCheck(tasks);
  const task = toCheck[0];
  if (!task) return null;

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.heading}>Did I file this right?</Text>
        <Text style={styles.note}>1 of {toCheck.length}</Text>
      </View>
      <Text style={styles.name}>{task.name}</Text>
      <Text style={styles.note}>
        Filed under <Text style={styles.strong}>{directory.filedUnder(task) || "?"}</Text> · {task.filingReason}
      </Text>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button label="Right" onPress={() => onUpdate(task, CONFIRM_FILING)} />
        </View>
        <View style={styles.button}>
          <Button label="Change…" onPress={() => setMoving(true)} quiet />
        </View>
      </View>

      <Modal visible={moving} animationType="slide" onRequestClose={() => setMoving(false)}>
        <View style={styles.picker}>
          <View style={styles.top}>
            <Text style={styles.pickerTitle}>Move "{task.name}" to</Text>
            <Button label="Cancel" onPress={() => setMoving(false)} quiet />
          </View>
          <ScrollView>
            {moveTargets(directory).map((target) => (
              <Pressable
                key={`${target.kind}:${target.id}`}
                accessibilityRole="button"
                onPress={() => {
                  setMoving(false);
                  onUpdate(task, moveTo(target));
                }}
                style={({ pressed }) => [styles.target, pressed && styles.pressed]}
              >
                <Text style={styles.targetName}>{target.name}</Text>
                <Text style={styles.note}>{target.kind === "project" ? "Project" : "Area"}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: WAITING_TONE.backgroundColor, borderRadius: radius, padding: spacing.md, marginHorizontal: spacing.md, marginTop: spacing.md, gap: spacing.xs },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heading: { fontSize: 15, fontWeight: "700", color: colors.text },
  name: { fontSize: 15, color: colors.text, marginTop: spacing.xs },
  note: { fontSize: 13, color: WAITING_TONE.color },
  strong: { fontWeight: "700" },
  buttons: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  button: { flex: 1 },
  picker: { flex: 1, backgroundColor: colors.bg, paddingTop: 56, paddingHorizontal: spacing.md },
  pickerTitle: { flex: 1, fontSize: 18, fontWeight: "700", color: colors.text },
  target: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  pressed: { backgroundColor: colors.surfaceSunk },
  targetName: { fontSize: 16, color: colors.text },
});

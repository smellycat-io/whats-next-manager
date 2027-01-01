import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NO_SPRINT_GOAL, SPRINT_GOAL_MAX } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { TextLink } from "../TextLink";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";

interface SprintGoalLineProps {
  goal: string | null;
  /** Given (whoever can edit the Project's tasks), the goal can be set or changed here. */
  onSave?: (goal: string) => Promise<boolean>;
}

/** A sprint's goal, or "Not picked yet", with Set goal or Change for those who may, as on the web (SPRINTS.md). */
export function SprintGoalLine({ goal, onSave }: SprintGoalLineProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (editing === null || !onSave) return;
    setSaving(true);
    if (await onSave(editing)) setEditing(null);
    setSaving(false);
  }

  if (editing !== null) {
    return (
      <View style={styles.form}>
        <TextField value={editing} onChangeText={setEditing} maxLength={SPRINT_GOAL_MAX} autoFocus placeholder="What this sprint is for" accessibilityLabel="Sprint goal" returnKeyType="done" onSubmitEditing={() => void save()} />
        <View style={styles.actions}>
          <Button label="Save" onPress={() => void save()} disabled={saving} />
          <Button label="Cancel" onPress={() => setEditing(null)} quiet />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.line}>
      {goal ? <Text style={styles.goal}>Goal: {goal}</Text> : <Text style={styles.none}>{NO_SPRINT_GOAL}</Text>}
      {onSave && <TextLink label={goal ? "Change" : "Set goal"} onPress={() => setEditing(goal ?? "")} />}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: spacing.sm },
  goal: { ...type.body, color: colors.text, flexShrink: 1 },
  none: { ...type.body, color: colors.muted, fontStyle: "italic" },
  form: { gap: spacing.sm },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.md },
});

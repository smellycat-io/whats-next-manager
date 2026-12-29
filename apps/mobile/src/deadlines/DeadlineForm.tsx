import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import type { Deadline, DeadlineInput } from "life-dashboard-shared-types";
import { clearDate, weekdayDate } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { TextLink } from "../dashboard/Card";
import { TextField } from "../TextField";
import { colors, spacing } from "../theme";

interface DeadlineFormProps {
  /** The deadline being edited; none for Add a deadline. */
  initial?: Deadline;
  submitLabel: string;
  /** Resolves true once saved, so the form can close. */
  onSave: (fields: DeadlineInput) => Promise<boolean>;
  onCancel: () => void;
  onDelete?: () => void;
}

/**
 * A deadline's name, date and what has to be done by then, as on the web.
 * The date is typed: "2027-03-15", "3/15/2027" or "Mar 15 2027" all read
 * the same (clearDate), and the form says what it read.
 */
export function DeadlineForm({ initial, submitLabel, onSave, onCancel, onDelete }: DeadlineFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [dateText, setDateText] = useState(initial?.date ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);
  const date = clearDate(dateText);

  async function save() {
    if (!date) return;
    setBusy(true);
    const saved = await onSave({ name: name.trim(), date, description: description.trim() || null });
    setBusy(false);
    if (saved && !initial) {
      setName("");
      setDateText("");
      setDescription("");
    }
  }

  function confirmDelete() {
    Alert.alert(`Delete "${initial?.name}"?`, "Its links to tasks go too. The tasks stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete it", style: "destructive", onPress: onDelete },
    ]);
  }

  return (
    <View style={styles.form} accessibilityLabel={initial ? `Edit ${initial.name}` : "New deadline"}>
      <Text style={styles.label}>Name</Text>
      <TextField value={name} onChangeText={setName} accessibilityLabel="Name" maxLength={200} />
      <Text style={styles.label}>Date</Text>
      <TextField value={dateText} onChangeText={setDateText} accessibilityLabel="Date" placeholder="Mar 15 2027" autoCorrect={false} />
      {dateText.trim() !== "" && (
        <Text style={date ? styles.hint : styles.problem}>{date ? `Reads as ${weekdayDate(date)}, ${date.slice(0, 4)}` : "Type one full date, like Mar 15 2027 or 2027-03-15."}</Text>
      )}
      <Text style={styles.label}>What has to be done by then</Text>
      <TextField value={description} onChangeText={setDescription} accessibilityLabel="What has to be done by then" multiline maxLength={2000} style={styles.description} />
      {!initial && <Text style={styles.hint}>When you save, the manager suggests matching tasks in this space for you to link. Tasks due after the date are flagged.</Text>}
      <View style={styles.actions}>
        <Button label={submitLabel} disabled={busy || !name.trim() || !date} onPress={() => void save()} />
        <TextLink label="Cancel" onPress={onCancel} />
        {onDelete && <TextLink label="Delete" onPress={confirmDelete} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.xs },
  label: { fontSize: 13, fontWeight: "600", color: colors.text, marginTop: spacing.sm },
  hint: { fontSize: 13, color: colors.muted },
  problem: { fontSize: 13, color: colors.error },
  description: { minHeight: 80, textAlignVertical: "top" },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: spacing.md },
});

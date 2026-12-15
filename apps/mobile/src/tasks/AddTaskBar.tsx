import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../Button";
import { TextField } from "../TextField";
import { colors, spacing } from "../theme";

/** Drops a task into Unsorted, where the dispatcher files it. */
export function AddTaskBar({ onAdd }: { onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setAdding(true);
    if (await onAdd(trimmed)) setName("");
    setAdding(false);
  }

  return (
    <View style={styles.bar}>
      <View style={styles.row}>
        <TextField
          style={styles.field}
          placeholder="Add a to-do"
          value={name}
          onChangeText={setName}
          onSubmitEditing={() => void add()}
          returnKeyType="done"
        />
        <Button label="Add" onPress={() => void add()} disabled={adding || !name.trim()} />
      </View>
      <Text style={styles.hint}>It goes to Unsorted to be filed. Put #agent in it for an agent to do it.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  field: { flex: 1 },
  hint: { color: colors.muted, fontSize: 12 },
});

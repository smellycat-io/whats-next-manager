import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Button } from "../Button";
import { StatusMessage } from "../StatusMessage";
import { colors, spacing } from "../theme";
import { AddTaskBar } from "./AddTaskBar";
import { TaskList } from "./TaskList";
import { TaskScreen } from "./TaskScreen";
import { useTasks } from "./useTasks";

/** The to-dos list, or one task's details once it's opened. */
export function TodosScreen({ onSignOut }: { onSignOut: () => void }) {
  const { tasks, directory, loading, error, addTask, updateTask, refresh } = useTasks();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const openTask = tasks.find((task) => task.id === openTaskId);

  if (openTask) {
    return (
      <TaskScreen
        task={openTask}
        tasks={tasks}
        directory={directory}
        error={error}
        onUpdate={(fields) => void updateTask(openTask, fields)}
        onBack={() => setOpenTaskId(null)}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>To-dos</Text>
        <Button label="Sign out" onPress={onSignOut} quiet />
      </View>
      <AddTaskBar onAdd={addTask} />
      {error && <StatusMessage text={error} error />}
      {loading ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <TaskList tasks={tasks} directory={directory} onOpen={setOpenTaskId} onRefresh={refresh} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.md },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  loading: { marginTop: spacing.xl },
});

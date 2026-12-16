import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { statusChange } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { StatusMessage } from "../StatusMessage";
import { colors, spacing } from "../theme";
import { AddTaskBar } from "./AddTaskBar";
import { FilingCheck } from "./FilingCheck";
import { SwipeLists } from "./SwipeLists";
import { TaskScreen } from "./TaskScreen";
import { useTasks } from "./useTasks";

/** The to-dos, as lists to swipe between, or one task's details once it's opened. */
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
      <FilingCheck tasks={tasks} directory={directory} onUpdate={(task, fields) => void updateTask(task, fields)} />
      {error && <StatusMessage text={error} error />}
      {loading ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <SwipeLists
          tasks={tasks}
          directory={directory}
          onOpen={setOpenTaskId}
          onComplete={(task) => void updateTask(task, statusChange("Done"))}
          onRefresh={refresh}
        />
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

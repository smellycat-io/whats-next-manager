import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { statusChange, type TaskFilter } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { StatusMessage } from "../StatusMessage";
import { colors, spacing, type } from "../theme";
import { AddTaskBar } from "./AddTaskBar";
import { FilingCheck } from "./FilingCheck";
import { SwipeLists } from "./SwipeLists";
import type { ListVisits } from "./useListVisits";
import type { TasksState } from "./useTasks";
import { Heading } from "../Heading";

interface TodosScreenProps {
  tasksState: TasksState;
  listVisits: ListVisits;
  /** The list to open on, as when an Area is picked on a dashboard or a space's List is opened. */
  startAt?: TaskFilter;
  onOpenTask: (taskId: string) => void;
  onSignOut: () => void;
}

/** The to-dos, as lists to swipe between. */
export function TodosScreen({ tasksState, listVisits, startAt, onOpenTask, onSignOut }: TodosScreenProps) {
  const { tasks, directory, loading, error, addTask, updateTask, refresh } = tasksState;
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Heading level={1} style={styles.title}>To-dos</Heading>
        <Button label="Sign out" onPress={onSignOut} quiet />
      </View>
      <AddTaskBar onAdd={addTask} />
      <FilingCheck tasks={tasks} directory={directory} onUpdate={(task, fields) => void updateTask(task, fields)} />
      {error && <StatusMessage text={error} error />}
      {loading || !listVisits.loaded ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <SwipeLists
          tasks={tasks}
          directory={directory}
          onOpen={onOpenTask}
          onComplete={(task) => void updateTask(task, statusChange("Done"))}
          onRefresh={refresh}
          listVisits={listVisits}
          startAt={startAt}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.md },
  title: { ...type.title, color: colors.text },
  loading: { marginTop: spacing.xl },
});

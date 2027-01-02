import { useState } from "react";
import { ViewSwitch } from "../ViewSwitch";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { statusChange, type TaskFilter, WORDS } from "life-dashboard-task-rules";
import { Button } from "../Button";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";
import { AddTaskBar } from "./AddTaskBar";
import { FilingCheck } from "./FilingCheck";
import type { Epic } from "life-dashboard-shared-types";
import { EpicsCard } from "../epics/EpicsCard";
import { SwipeLists, type TodosView } from "./SwipeLists";
import type { ListVisits } from "./useListVisits";
import type { TasksState } from "./useTasks";
import { useTaskOrders } from "./useTaskOrders";
import { Heading } from "../Heading";

interface TodosScreenProps {
  tasksState: TasksState;
  /** Opens an epic from a Workspace Project List's Epics side. */
  onOpenEpic: (epic: Epic) => void;
  currentUserId: string | null;
  listVisits: ListVisits;
  /** The list to open on, as when an Area is picked on a dashboard or a space's List is opened. */
  startAt?: TaskFilter;
  onOpenTask: (taskId: string) => void;
  onSignOut: () => void;
}

const TODOS_VIEWS: { view: TodosView; label: string }[] = [
  { view: "list", label: "List" },
  { view: "kanban", label: WORDS.board },
];

/** The to-dos, as lists to swipe between. */
export function TodosScreen({ tasksState, listVisits, startAt, onOpenTask, onOpenEpic, currentUserId, onSignOut }: TodosScreenProps) {
  const { tasks, allTasks, directory, loading, error, addTask, updateTask, refresh } = tasksState;
  // The search narrows every list to the open tasks that match (task-rules matchesSearch, as on the web).
  const [query, setQuery] = useState("");
  const [view, setView] = useState<TodosView>("list");
  const taskOrders = useTaskOrders();
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Heading level={1} style={styles.title}>To-dos</Heading>
        <Button label="Sign out" onPress={onSignOut} quiet />
      </View>
      <AddTaskBar onAdd={addTask} />
      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder="Search tasks"
        accessibilityLabel="Search tasks"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={styles.search}
      />
      <FilingCheck tasks={tasks} directory={directory} onUpdate={(task, fields) => void updateTask(task, fields)} />
      <View style={styles.views}>
        <ViewSwitch views={TODOS_VIEWS} current={view} onChange={setView} />
      </View>
      {error && <StatusMessage text={error} error />}
      {taskOrders.error && <StatusMessage text={taskOrders.error} error />}
      {loading || !listVisits.loaded ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <SwipeLists
          epics={(project, side) =>
            project.workspaceId && (
              <EpicsCard
                workspaceId={project.workspaceId}
                place={{ kind: "project", id: project.id }}
                newEpic={{ projectId: project.id, deskId: null }}
                tasksState={tasksState}
                currentUserId={currentUserId}
                onOpen={onOpenEpic}
                side={side}
              />
            )
          }
          tasks={tasks}
          allTasks={allTasks}
          directory={directory}
          onOpen={onOpenTask}
          onComplete={(task) => void updateTask(task, statusChange("Done"))}
          onRefresh={refresh}
          listVisits={listVisits}
          startAt={startAt}
          query={query}
          view={view}
          taskOrders={taskOrders}
          onMove={(task, status) => void updateTask(task, statusChange(status))}
          onUpdate={(task, fields) => void updateTask(task, fields)}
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
  views: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, alignItems: "flex-start" },
  search: { marginHorizontal: spacing.md, marginTop: spacing.sm },
});

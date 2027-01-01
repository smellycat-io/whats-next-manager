import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Project, TaskInput } from "life-dashboard-shared-types";
import { messageOf } from "life-dashboard-api-client";
import { Button } from "../Button";
import { Pill } from "../Pill";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { TextField } from "../TextField";
import { spacing } from "../theme";
import type { TasksState } from "./useTasks";

interface QuickAddTaskProps {
  /** The projects it can go into; with several, a choice. None: no box. */
  choices: Project[];
  /** What every task added here starts with, such as its desk or epic. */
  fields: TaskInput;
  placeholder: string;
  tasksState: TasksState;
  /** Given, the box opens with this name (a desk's gap). */
  initialName?: string;
  onAdded?: () => void;
}

/** "Add a task" for a desk or an epic, as on the web: a name and, when there's a choice, a project; the task starts in it. */
export function QuickAddTask({ choices, fields, placeholder, tasksState, initialName, onAdded }: QuickAddTaskProps) {
  const { api } = useServices();
  const [name, setName] = useState(initialName ?? "");
  const [projectId, setProjectId] = useState(choices[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  if (choices.length === 0) return null;

  async function add() {
    const project = choices.find((each) => each.id === projectId) ?? choices[0];
    if (!name.trim()) return;
    try {
      const task = { ...fields, name: name.trim(), source: "phone" as const };
      await (project.shared ? api.createTask(task, project.id) : api.createTask({ ...task, projectId: project.id }));
      setName("");
      setError(null);
      await tasksState.refresh();
      onAdded?.();
    } catch (addError) {
      setError(`Couldn't add it: ${messageOf(addError)}`);
    }
  }

  return (
    <View style={styles.add}>
      <TextField accessibilityLabel="Task name" placeholder={placeholder} value={name} onChangeText={setName} />
      {choices.length > 1 && (
        <View style={styles.choices}>
          {choices.map((project) => (
            <Pill key={project.id} label={project.name} on={project.id === (projectId || choices[0].id)} onPress={() => setProjectId(project.id)} />
          ))}
        </View>
      )}
      <Button label="Add a task" onPress={() => void add()} disabled={!name.trim()} />
      {error && <StatusMessage text={error} error />}
    </View>
  );
}

const styles = StyleSheet.create({
  add: { gap: spacing.sm },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
});

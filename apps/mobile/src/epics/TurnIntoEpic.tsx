import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { can, type Epic, type Task } from "life-dashboard-shared-types";
import { type TaskDirectory, epicNameOf, epicOwnerOf, keptWithTask, memberName, whyNotAnEpic, WORDS, capitalized } from "life-dashboard-task-rules";
import { useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import { PeopleSwitch } from "../tasks/PeopleSwitch";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";

interface TurnIntoEpicProps {
  /** A task in one of the Workspace's Projects. */
  task: Task & { projectId: string };
  workspaceId: string;
  currentUserId: string | null;
  directory: TaskDirectory;
  /** Opens the new epic, with Undo. */
  onConverted: (epic: Epic) => void;
}

type Draft = { name: string; description: string; ownerUserId: string };

/**
 * "Turn into an epic" on a Workspace Project task's screen, for Owners and
 * Managers, as on the web (EPICS.md, From a task): a confirm with the
 * epic's name, result and owner, and what stays with the task.
 */
export function TurnIntoEpic({ task, workspaceId, currentUserId, directory, onConverted }: TurnIntoEpicProps) {
  const { api } = useServices();
  const people = useWorkspacePeople(api, workspaceId);
  const { fromTask, error } = useEpics(api, workspaceId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const workspace = directory.workspace(workspaceId);
  if (!workspace || !can(workspace.role, "epics", "edit") || !currentUserId) return null;
  const refusal = whyNotAnEpic(task);
  const kept = keptWithTask(task);

  if (!draft) {
    return (
      <View style={styles.box}>
        <Button
          label={`Turn into ${WORDS.anEpic}`}
          quiet
          disabled={refusal !== null}
          onPress={() => setDraft({ name: epicNameOf(task.name), description: task.description ?? "", ownerUserId: epicOwnerOf(task, new Set(people.map((person) => person.userId)), currentUserId) })}
        />
        {refusal && <Text style={styles.muted}>{refusal}</Text>}
      </View>
    );
  }

  async function convert(fields: Draft) {
    setSaving(true);
    const epic = await fromTask({ projectId: task.projectId, taskId: task.id, name: fields.name.trim(), description: fields.description.trim() || null, ownerUserId: fields.ownerUserId });
    setSaving(false);
    if (epic) onConverted(epic);
  }

  const change = (fields: Partial<Draft>) => setDraft({ ...draft, ...fields });
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Its subtasks become the {WORDS.epic}&apos;s tasks, in order, and its comments move with it. Anything waiting on this task waits on the {WORDS.epic}.</Text>
      <TextField accessibilityLabel={`${capitalized(WORDS.epic)} name`} value={draft.name} onChangeText={(name) => change({ name })} maxLength={120} />
      <TextField accessibilityLabel="The result we want" placeholder="The result we want" value={draft.description} onChangeText={(description) => change({ description })} maxLength={20000} multiline />
      <Text style={styles.label}>Owner</Text>
      <PeopleSwitch label="Owner" choices={people.map((person) => ({ id: person.userId, label: memberName(person) }))} value={draft.ownerUserId} onChange={(ownerUserId) => change({ ownerUserId })} />
      {kept.length > 0 && (
        <Text style={styles.muted}>{capitalized(WORDS.anEpic)} has no deadline, status, priority, cost or Involved people. These stay with the original task, which is kept out of sight: {kept.join(", ")}.</Text>
      )}
      {error && <StatusMessage text={error} error />}
      <View style={styles.actions}>
        <Button label={`Turn into ${WORDS.anEpic}`} onPress={() => void convert(draft)} disabled={saving || !draft.name.trim()} />
        <Button label="Cancel" onPress={() => setDraft(null)} quiet />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm, marginTop: spacing.md },
  actions: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  text: { ...type.body, color: colors.text },
  label: { ...type.label, color: colors.text },
  muted: { ...type.small, color: colors.muted },
});

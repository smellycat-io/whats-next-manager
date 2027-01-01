import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type Epic, can } from "life-dashboard-shared-types";
import { type EpicPlace, epicPlaceKey, epicSummary, epicTasks, epicsIn, inSharedOrder } from "life-dashboard-task-rules";
import { useEpics } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { Card } from "../dashboard/Card";
import { TextLink } from "../TextLink";
import { StatusMessage } from "../StatusMessage";
import type { TasksState } from "../tasks/useTasks";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";
import { EpicRow } from "./EpicRow";
import { useServices } from "../services";

interface EpicsCardProps {
  workspaceId: string;
  place: EpicPlace;
  /** Where a new epic goes: the screen's Project or desk. */
  newEpic: { projectId: string | null; deskId: string | null };
  tasksState: TasksState;
  currentUserId: string | null;
  onOpen: (epic: Epic) => void;
}

/**
 * A place's epics on the phone, as on the web (EPICS.md): open ones in the
 * shared order (set on the web), Add an epic for Owners and Managers, and
 * the closed ones under a Closed fold. Hidden for someone who can't add one while there are none.
 */
export function EpicsCard({ workspaceId, place, newEpic, tasksState, currentUserId, onOpen }: EpicsCardProps) {
  const { api } = useServices();
  const { allTasks, directory } = tasksState;
  const { epics, orders, error, create } = useEpics(api, workspaceId);
  const [name, setName] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const role = directory.workspace(workspaceId)?.role;
  const canEdit = role !== undefined && can(role, "epics", "edit");
  const here = epicsIn(epics ?? [], place);
  const open = inSharedOrder(
    here.filter((epic) => epic.status === "Open"),
    orders[epicPlaceKey(place)],
  );
  const closed = here.filter((epic) => epic.status === "Closed");
  if (epics === null || (here.length === 0 && !canEdit)) return null;

  const row = (epic: Epic) => <EpicRow key={epic.id} epic={epic} summary={epicSummary(epic, epicTasks(epic, allTasks), allTasks, directory)} onOpen={onOpen} />;

  async function add() {
    if (!name?.trim() || !currentUserId) return;
    if (await create({ name: name.trim(), description: result.trim() || null, ownerUserId: currentUserId, ...newEpic })) {
      setName(null);
      setResult("");
    }
  }

  return (
    <Card title="Epics" sub={open.length ? `${open.length} open` : undefined} link={canEdit && name === null ? { label: "Add an epic", onPress: () => setName("") } : undefined}>
      {error && <StatusMessage text={error} error />}
      {name !== null && (
        <View style={styles.form}>
          <TextField accessibilityLabel="Epic name" placeholder="Form the MAF trust" value={name} onChangeText={setName} maxLength={120} autoFocus />
          <TextField accessibilityLabel="The result we want" placeholder="The result we want" value={result} onChangeText={setResult} maxLength={300} />
          <View style={styles.actions}>
            <Button label="Add epic" onPress={() => void add()} disabled={!name.trim()} />
            <Button label="Cancel" onPress={() => setName(null)} quiet />
          </View>
        </View>
      )}
      {open.length === 0 && <Text style={styles.muted}>No open epics. An epic is one result that takes several tasks.</Text>}
      {open.map(row)}
      {closed.length > 0 && <TextLink label={`${showClosed ? "Hide closed" : "Closed"} (${closed.length})`} onPress={() => setShowClosed((shown) => !shown)} />}
      {showClosed && closed.map(row)}
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  muted: { ...type.small, color: colors.muted },
});

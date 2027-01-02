import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type Epic, can } from "life-dashboard-shared-types";
import { EPIC_SORTS, type EpicPlace, type EpicSort, epicPlaceKey, epicSummary, epicTasks, epicsIn, inSharedOrder, memberName, sortEpicRows, WORDS, capitalized, NOT_IN_AN_EPIC } from "life-dashboard-task-rules";
import { useEpics, useWorkspacePeople } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { Card } from "../dashboard/Card";
import { TextLink } from "../TextLink";
import { StatusMessage } from "../StatusMessage";
import type { TasksState } from "../tasks/useTasks";
import { TextField } from "../TextField";
import { colors, spacing, type } from "../theme";
import { ViewSwitch } from "../ViewSwitch";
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
  /** As a Workspace Project List's Epics side (LIST.md, The Epics side): owners, the sort, and the open tasks in no epic. */
  side?: { notInEpic: number; onShowNotInEpic: () => void };
}

/**
 * A place's epics on the phone, as on the web (EPICS.md): open ones in the
 * shared order (set on the web), Add an epic for Owners and Managers, and
 * the closed ones under a Closed fold. Hidden for someone who can't add one while there are none.
 */
export function EpicsCard({ workspaceId, place, newEpic, tasksState, currentUserId, onOpen, side }: EpicsCardProps) {
  const { api } = useServices();
  const { allTasks, directory } = tasksState;
  const { epics, orders, error, create } = useEpics(api, workspaceId);
  const [name, setName] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [sort, setSort] = useState<EpicSort>("order");
  const people = useWorkspacePeople(api, workspaceId);
  const role = directory.workspace(workspaceId)?.role;
  const canEdit = role !== undefined && can(role, "epics", "edit");
  const here = epicsIn(epics ?? [], place);
  const open = inSharedOrder(
    here.filter((epic) => epic.status === "Open"),
    orders[epicPlaceKey(place)],
  );
  const closed = here.filter((epic) => epic.status === "Closed");
  if (epics === null || (here.length === 0 && !canEdit && !side)) return null;

  const withSummary = (epic: Epic) => ({ epic, summary: epicSummary(epic, epicTasks(epic, allTasks), allTasks, directory) });
  const ownerOf = (userId: string) => {
    const owner = people.find((person) => person.userId === userId);
    return owner ? memberName(owner) : "Someone";
  };
  const row = ({ epic, summary }: ReturnType<typeof withSummary>) => (
    <EpicRow key={epic.id} epic={epic} summary={summary} onOpen={onOpen} ownerName={side ? ownerOf(epic.ownerUserId) : undefined} />
  );

  async function add() {
    if (!name?.trim() || !currentUserId) return;
    if (await create({ name: name.trim(), description: result.trim() || null, ownerUserId: currentUserId, ...newEpic })) {
      setName(null);
      setResult("");
    }
  }

  return (
    <Card title={capitalized(WORDS.epics)} sub={open.length ? `${open.length} open` : undefined} link={canEdit && name === null ? { label: `Add ${WORDS.anEpic}`, onPress: () => setName("") } : undefined}>
      {error && <StatusMessage text={error} error />}
      {name !== null && (
        <View style={styles.form}>
          <TextField accessibilityLabel={`${capitalized(WORDS.epic)} name`} placeholder="Form the MAF trust" value={name} onChangeText={setName} maxLength={120} autoFocus />
          <TextField accessibilityLabel="The result we want" placeholder="The result we want" value={result} onChangeText={setResult} maxLength={300} />
          <View style={styles.actions}>
            <Button label={`Add ${WORDS.anEpic}`} onPress={() => void add()} disabled={!name.trim()} />
            <Button label="Cancel" onPress={() => setName(null)} quiet />
          </View>
        </View>
      )}
      {open.length === 0 && <Text style={styles.muted}>No open {WORDS.epics}. {capitalized(WORDS.anEpic)} is one result that takes several tasks.</Text>}
      {side && open.length > 1 && <ViewSwitch views={EPIC_SORTS.map((option) => ({ view: option.key, label: option.label }))} current={sort} onChange={setSort} />}
      {sortEpicRows(open.map(withSummary), sort).map(row)}
      {side && (
        <View style={styles.actions}>
          <Text style={styles.muted}>
            {NOT_IN_AN_EPIC}: {side.notInEpic} open task{side.notInEpic === 1 ? "" : "s"}.
          </Text>
          {side.notInEpic > 0 && <TextLink label="See them" onPress={side.onShowNotInEpic} />}
        </View>
      )}
      {closed.length > 0 && <TextLink label={`${showClosed ? "Hide closed" : "Closed"} (${closed.length})`} onPress={() => setShowClosed((shown) => !shown)} />}
      {showClosed && closed.map((epic) => row(withSummary(epic)))}
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  muted: { ...type.small, color: colors.muted },
});

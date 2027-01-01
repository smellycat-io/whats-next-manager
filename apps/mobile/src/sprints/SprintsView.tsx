import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { type Task, type Workspace, can } from "life-dashboard-shared-types";
import { currentSprint, inSprint, isLead, localToday, matchesFilter, quarterAt, sprintAnchorOf, sprintLeads, sprintPeriodOn, sprintPlan, statusChange, waitingLookup, weekdayDate } from "life-dashboard-task-rules";
import { useSprintGoals } from "life-dashboard-app-hooks";
import { Badge } from "../Badge";
import { Card } from "../dashboard/Card";
import { StatusMessage } from "../StatusMessage";
import { TaskRow } from "../tasks/TaskRow";
import type { TasksState } from "../tasks/useTasks";
import { colors, radius, spacing, type } from "../theme";
import { ViewSwitch } from "../ViewSwitch";
import { SprintHeader } from "./SprintHeader";
import { SprintRow } from "./SprintRow";
import { useServices } from "../services";

type Tab = "sprint" | "quarter";
const TABS: { view: Tab; label: string }[] = [
  { view: "sprint", label: "This sprint" },
  { view: "quarter", label: "This quarter" },
];

interface SprintsViewProps {
  workspace: Workspace;
  tasksState: TasksState;
  onOpenTask: (taskId: string) => void;
}

/**
 * A Workspace's sprint calendar, as on the web (SPRINTS.md): This sprint,
 * its days with what's due on each and what can be done any day, and This
 * quarter, its six sprints and planning week with their goals.
 */
export function SprintsView({ workspace, tasksState, onOpenTask }: SprintsViewProps) {
  const { api } = useServices();
  const { allTasks, directory, updateTask } = tasksState;
  const [tab, setTab] = useState<Tab>("sprint");
  const [lead, setLead] = useState<string | null>(null);
  const today = localToday();
  const anchor = sprintAnchorOf(workspace);
  const { sprint, planning } = currentSprint(anchor, today);
  const quarter = quarterAt(anchor, sprint.quarter.index);
  const { goals, error, save } = useSprintGoals(api, workspace.id, quarter.start, quarter.end);
  const saveGoal = can(workspace.role, "sprints", "edit") ? (startDate: string) => (goal: string) => save(startDate, goal) : undefined;

  const inThisSprint = inSprint(
    allTasks.filter((task) => matchesFilter(task, { kind: "workspace", id: workspace.id }, directory)),
    sprint,
  );
  const leads = sprintLeads(inThisSprint, directory);
  const plan = sprintPlan(lead === null ? inThisSprint : inThisSprint.filter((task) => isLead(task, lead)), sprint, directory, today);
  const waitingOn = waitingLookup(allTasks);
  const nowPeriod = sprintPeriodOn(anchor, today);
  const rows = (tasks: Task[]) =>
    tasks.map((task) => <TaskRow key={task.id} task={task} directory={directory} waiting={waitingOn(task)} onOpen={onOpenTask} onComplete={(done) => void updateTask(done, statusChange("Done"))} />);
  const people = [{ userId: null, name: "Everyone" }, ...leads];

  return (
    <View style={styles.view}>
      <ViewSwitch views={TABS} current={tab} onChange={setTab} />
      {error && <StatusMessage text={error} error />}
      {tab === "sprint" ? (
        <>
          <Card title="This sprint">
            <SprintHeader sprint={sprint} planning={planning} goal={goals.get(sprint.start) ?? null} onSaveGoal={saveGoal?.(sprint.start)} />
          </Card>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people} accessibilityLabel="Lead">
            {people.map((person) => (
              <Pressable
                key={person.userId ?? "everyone"}
                accessibilityRole="button"
                accessibilityState={{ selected: lead === person.userId }}
                onPress={() => setLead(person.userId)}
                style={[styles.person, lead === person.userId && styles.personOn]}
              >
                <Text style={[styles.personLabel, lead === person.userId && styles.personLabelOn]}>{person.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {plan.overdue.length > 0 && <Day title="Overdue" tone="overdue" count={plan.overdue.length}>{rows(plan.overdue)}</Day>}
          {plan.days.map((day) => (
            <Day key={day.date} title={weekdayDate(day.date)} tone={day.date === today ? "today" : undefined} count={day.tasks.length}>
              {rows(day.tasks)}
            </Day>
          ))}
          <Day title="Any day this sprint" count={plan.anyDay.length}>
            {plan.anyDay.length === 0 ? <Text style={styles.hint}>Nothing in To Do or In Progress without a date.</Text> : rows(plan.anyDay)}
          </Day>
        </>
      ) : (
        <>
          <Text style={styles.quarter}>
            {quarter.label}: {weekdayDate(quarter.start)} to {weekdayDate(quarter.end)}
          </Text>
          {[...quarter.sprints, quarter.planning].map((period) => (
            <SprintRow
              key={period.start}
              period={period}
              goal={period.kind === "sprint" ? (goals.get(period.start) ?? null) : null}
              current={period.start === nowPeriod.start}
              onSaveGoal={period.kind === "sprint" ? saveGoal?.(period.start) : undefined}
            />
          ))}
        </>
      )}
    </View>
  );
}

/** One day of the sprint, or Overdue or Any day: its name and count, then its tasks; an empty day is one line. */
function Day({ title, tone, count, children }: { title: string; tone?: "today" | "overdue"; count: number; children: ReactNode }) {
  return (
    <View style={[styles.day, tone === "today" && styles.today]}>
      <View style={styles.dayHeader}>
        <Text style={[styles.dayTitle, count === 0 && styles.dayEmpty, tone === "overdue" && styles.overdue]}>{title}</Text>
        {tone === "today" && <Badge label="Today" />}
        <Text style={styles.count}>{count}</Text>
      </View>
      {count > 0 || title === "Any day this sprint" ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  view: { gap: spacing.md },
  people: { gap: spacing.sm },
  person: { height: 32, paddingHorizontal: spacing.md, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: "center" },
  personOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  personLabel: { ...type.small, color: colors.text },
  personLabelOn: { color: colors.accentText, fontWeight: "600" },
  day: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.surface },
  today: { borderColor: colors.accent, borderLeftWidth: 4 },
  dayHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dayTitle: { ...type.label, color: colors.text, flex: 1 },
  dayEmpty: { color: colors.muted, fontWeight: "400" },
  overdue: { color: colors.error },
  count: { ...type.small, color: colors.muted },
  hint: { ...type.small, color: colors.muted },
  quarter: { ...type.heading, color: colors.text },
});

import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { DriveSpace } from "life-dashboard-api-client";
import { can } from "life-dashboard-shared-types";
import {
  contextOf,
  type DashboardScope,
  type DashboardTracker,
  localToday,
  type OpenQuestion,
  programsOf,
  projectCards,
  questionGroups,
  type SpaceItem,
  spaceItems,
  sprintLists,
  sprintTasks,
  statusChange,
  type TaskDirectory,
  tasksInScope,
  trackerOf,
  trackerSpaces,
  withAnswer,
} from "life-dashboard-task-rules";
import { Button } from "../Button";
import { messageOf } from "../errors";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import type { TasksState } from "../tasks/useTasks";
import { colors, spacing, type } from "../theme";
import { BudgetComingSoonCard } from "../budget/ComingSoon";
import { BudgetPreview } from "./BudgetPreview";
import { CalendarCard } from "./CalendarCard";
import { ManagerPrompt } from "./ManagerPrompt";
import { ProjectCards } from "./ProjectCards";
import { QuestionsCard } from "./QuestionsCard";
import { SpacesMenu } from "./SpacesMenu";
import { SprintCard } from "./SprintCard";
import { useBudget } from "./useBudget";
import { useTrackers } from "./useTrackers";

/** Whose dashboard: Home, a Workspace or a Project. */
export type DashboardOf = { kind: "home" } | { kind: "workspace"; id: string } | { kind: "project"; id: string };

interface DashboardScreenProps {
  of: DashboardOf;
  tasksState: TasksState;
  currentUserId: string | null;
  visits: Record<string, number>;
  onOpenTask: (taskId: string) => void;
  onOpenSpace: (item: Pick<SpaceItem, "kind" | "id">) => void;
  onOpenBudget: (scope: Exclude<DashboardOf, { kind: "home" }> | null) => void;
  /** Whether budgets show, or Coming soon while they're in preview. */
  budgetOn: boolean;
  onEditLadder: () => void;
  /** Back to Home, from a Workspace's or Project's dashboard. */
  onBack?: () => void;
}

/**
 * A dashboard as one scrolling screen, in the wireframe's order (BUDGETS.md,
 * Dashboards): the manager prompt, the spaces menu, the calendar, the
 * two-week sprint, open questions, the budget preview, and project (or
 * program) cards.
 */
export function DashboardScreen({ of, tasksState, currentUserId, budgetOn, visits, onOpenTask, onOpenSpace, onOpenBudget, onEditLadder, onBack }: DashboardScreenProps) {
  const { api } = useServices();
  const { allTasks, directory, updateTask, removeTask, refresh } = tasksState;
  const [error, setError] = useState<string | null>(null);
  const today = localToday();
  const ofId = of.kind === "home" ? "" : of.id;
  const space: DriveSpace = of.kind === "home" ? { kind: "home", id: "me" } : of;

  const spaces = useMemo(() => trackerSpaces(of, directory), [of.kind, ofId, directory]);
  const { trackers, reload: reloadTrackers } = useTrackers(spaces);
  const programs = useMemo(() => programsOf(trackerOf(trackers, of.kind === "project" ? of.id : undefined)), [trackers, of.kind, ofId]);
  const scope: DashboardScope = of.kind === "project" ? { kind: "project", id: of.id, programs } : of;
  const tasks = tasksInScope(allTasks, scope, directory);
  const { budget } = useBudget(space, budgetOn && canSeeBudget(of, directory));

  async function answerTracker(where: DashboardTracker["space"], question: OpenQuestion, answer: string): Promise<boolean> {
    const row = trackers.find((tracker) => tracker.space.kind === where.kind && tracker.space.id === where.id)?.rows.find((each) => each.id === question.rowId);
    try {
      // The row's one place for the client's answers; the manager folds them in (TRACKER.md).
      await api.updateTrackerRow(where, question.rowId, { clientAnswer: withAnswer(row, question, answer) });
      await reloadTrackers();
      setError(null);
      return true;
    } catch (answerError) {
      setError(`Couldn't save the answer: ${messageOf(answerError)}`);
      return false;
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Header of={of} directory={directory} today={today} onBack={onBack} />
      <ManagerPrompt space={space} kind={of.kind} onChanged={() => void refresh()} />
      <SpacesMenu items={spaceItems(allTasks, directory)} directory={directory} visits={visits} current={of.kind === "home" ? undefined : of} onOpen={onOpenSpace} onEditLadder={onEditLadder} />
      <CalendarCard tasks={tasks} today={today} onOpenTask={onOpenTask} />
      <SprintCard
        lists={sprintLists(sprintTasks(tasks, directory, today), scope, directory, currentUserId)}
        today={today}
        contextOf={(task) => contextOf(task, scope, directory)}
        onOpenTask={onOpenTask}
        onComplete={(task) => void updateTask(task, statusChange("Done"))}
      />
      <QuestionsCard
        groups={questionGroups(scope, tasks, trackers, today, { costs: budgetOn })}
        directory={directory}
        today={today}
        onUpdateTask={(task, fields) => void updateTask(task, fields)}
        onRemoveTask={(task) => void removeTask(task)}
        onAnswerTracker={answerTracker}
      />
      {error && <StatusMessage text={error} error />}
      {!budgetOn ? (
        <BudgetComingSoonCard onOpen={() => onOpenBudget(null)} />
      ) : (
        budget && <BudgetPreview budget={budget} onOpen={() => onOpenBudget(of.kind === "home" ? null : of)} />
      )}
      <ProjectCards title={of.kind === "project" ? "Programs" : "Projects"} cards={projectCards(scope, tasks, trackers, directory, today)} today={today} onOpen={(id) => onOpenSpace({ kind: "project", id })} />
    </ScrollView>
  );
}

/** Whether the person's role lets them see this space's budget (PERMISSIONS.md); their own spaces always. */
function canSeeBudget(of: DashboardOf, directory: TaskDirectory): boolean {
  if (of.kind === "home") return true;
  const role = of.kind === "workspace" ? directory.workspace(of.id)?.role : directory.project(of.id)?.role;
  return !role || can(role, "budget", "view");
}

function Header({ of, directory, today, onBack }: { of: DashboardOf; directory: TaskDirectory; today: string; onBack?: () => void }) {
  const project = of.kind === "project" ? directory.project(of.id) : undefined;
  const workspace = of.kind === "workspace" ? directory.workspace(of.id) : project?.workspaceId ? directory.workspace(project.workspaceId) : undefined;
  const above = of.kind === "home" ? new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : of.kind === "workspace" ? "Workspace" : workspace ? `${workspace.name} / Project` : "Project";
  const name = of.kind === "home" ? "Home" : of.kind === "workspace" ? (workspace?.name ?? "Workspace") : (project?.name ?? "Project");
  return (
    <View style={styles.header}>
      {onBack && <Button label="‹ Home" onPress={onBack} quiet />}
      <Text style={styles.above}>{above}</Text>
      <Text style={styles.title} accessibilityRole="header">
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  header: { paddingHorizontal: spacing.xs },
  above: { ...type.small, color: colors.muted },
  title: { ...type.display, color: colors.text },
});

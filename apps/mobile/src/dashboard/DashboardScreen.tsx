import { type ReactNode, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { type DriveSpace, messageOf } from "life-dashboard-api-client";
import { type Desk, type Epic, can } from "life-dashboard-shared-types";
import {
  contextOf,
  type DashboardScope,
  type DeskSpace,
  type DashboardTracker,
  localToday,
  type OpenQuestion,
  programsOf,
  projectCards,
  questionGroups,
  type SpaceItem,
  spaceItems,
  sprintLists,
  statusChange,
  type TaskDirectory,
  tasksInScope,
  trackerOf,
  trackerSpaces,
  withAnswer,
} from "life-dashboard-task-rules";
import { useTrackers } from "life-dashboard-app-hooks";
import { Button } from "../Button";
import { useServices } from "../services";
import { StatusMessage } from "../StatusMessage";
import type { TasksState } from "../tasks/useTasks";
import { ASSIGNEE_TONE, colors, spacing, type } from "../theme";
import { Badge } from "../Badge";
import { ViewSwitch } from "../ViewSwitch";
import { BudgetComingSoonCard } from "../budget/ComingSoon";
import { BudgetPreview } from "./BudgetPreview";
import { CalendarCard } from "./CalendarCard";
import { ManagerPrompt } from "./ManagerPrompt";
import { ProjectCards } from "./ProjectCards";
import { QuestionsCard, QuestionsPreview } from "./QuestionsCard";
import { SpacesMenu } from "./SpacesMenu";
import { SprintCard } from "./SprintCard";
import { CurrentSprintCard } from "./CurrentSprintCard";
import { SprintsView } from "../sprints/SprintsView";
import { useBudget } from "./useBudget";
import { useCalendarDeadlines } from "./useCalendarDeadlines";
import { Heading } from "../Heading";
import { DeadlinesView } from "../deadlines/DeadlinesView";
import { DesksCard } from "../desks/DesksCard";
import { EpicsCard } from "../epics/EpicsCard";
import { useDesks } from "../desks/useDesks";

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
  /** Opens the To-dos tab on this space's list. */
  onOpenList: (item: Pick<SpaceItem, "kind" | "id">) => void;
  /** Back to Home, from a Workspace's or Project's dashboard. */
  onBack?: () => void;
  /** Opens one of a Workspace's or Project's desks (DESKS.md). */
  onOpenDesk: (desk: Desk) => void;
  /** Opens one of a Workspace's epics (EPICS.md). */
  onOpenEpic: (epic: Epic) => void;
}

/** The phone's views of a space (BUDGETS.md, Dashboards); List opens To-dos. Kanban, Tracker and the rest join as their screens are built. */
type DashboardView = "dashboard" | "list" | "deadlines" | "sprints" | "questions";

/**
 * A dashboard as one scrolling screen, in the wireframe's order (BUDGETS.md,
 * Dashboards): the manager prompt, the spaces menu, the calendar, the
 * two-week sprint (on a Workspace, its current sprint, SPRINTS.md), open questions, the budget preview, and project (or
 * program) cards.
 */
export function DashboardScreen({ of, tasksState, currentUserId, budgetOn, visits, onOpenTask, onOpenSpace, onOpenBudget, onEditLadder, onOpenList, onBack, onOpenDesk, onOpenEpic }: DashboardScreenProps) {
  const { api } = useServices();
  const { allTasks, directory, updateTask, removeTask, refresh } = tasksState;
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<DashboardView>("dashboard");
  const today = localToday();
  const ofId = of.kind === "home" ? "" : of.id;
  const space: DriveSpace = of.kind === "home" ? { kind: "home", id: "me" } : of;

  const spaces = useMemo(() => trackerSpaces(of, directory), [of.kind, ofId, directory]);
  const { trackers, reload: reloadTrackers } = useTrackers(api, spaces);
  const programs = useMemo(() => programsOf(trackerOf(trackers, of.kind === "project" ? of.id : undefined)), [trackers, of.kind, ofId]);
  const scope: DashboardScope = of.kind === "project" ? { kind: "project", id: of.id, programs } : of;
  const tasks = tasksInScope(allTasks, scope, directory);
  const { budget } = useBudget(space, budgetOn && canSeeBudget(of, directory));
  const deadlines = useCalendarDeadlines(space);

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

  // A Workspace runs on its sprint calendar (SPRINTS.md); Home and Projects keep the rolling two weeks.
  const workspace = of.kind === "workspace" ? directory.workspace(of.id) : undefined;
  // A Workspace Project's epics, or the Workspace's own (no project), as on the web (EPICS.md).
  const ownProject = of.kind === "project" ? directory.project(of.id) : undefined;
  const epicsHere = ownProject?.shared && ownProject.workspaceId
    ? { workspaceId: ownProject.workspaceId, place: { kind: "project" as const, id: ownProject.id }, newEpic: { projectId: ownProject.id, deskId: null } }
    : workspace
      ? { workspaceId: workspace.id, place: { kind: "workspace" as const }, newEpic: { projectId: null, deskId: null } }
      : null;
  const groups = questionGroups(scope, tasks, trackers, today, { costs: budgetOn });
  const views: { view: DashboardView; label: string }[] = [
    { view: "dashboard", label: "Dashboard" },
    ...(of.kind === "home" ? [] : [{ view: "list" as const, label: "List" }, { view: "deadlines" as const, label: "Deadlines" }]),
    ...(workspace ? [{ view: "sprints" as const, label: "Sprints" }] : []),
    { view: "questions", label: "Questions" },
  ];
  const header = (
    <Header
      of={of}
      directory={directory}
      today={today}
      onBack={onBack}
      onOpenWorkspace={(id) => onOpenSpace({ kind: "workspace", id })}
      switcher={<ViewSwitch views={views} current={view} onChange={(next) => (next === "list" && of.kind !== "home" ? onOpenList(of) : setView(next))} />}
    />
  );

  if (view === "deadlines" && of.kind !== "home") {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        <DeadlinesView of={of} tasksState={tasksState} onOpenTask={onOpenTask} />
      </ScrollView>
    );
  }

  if (view === "sprints" && workspace) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        <SprintsView workspace={workspace} tasksState={tasksState} onOpenTask={onOpenTask} />
      </ScrollView>
    );
  }

  if (view === "questions") {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        {error && <StatusMessage text={error} error />}
        <QuestionsCard
          groups={groups}
          directory={directory}
          today={today}
          spaceName={spaceName(of, directory)}
          onUpdateTask={(task, fields) => void updateTask(task, fields)}
          onRemoveTask={(task) => void removeTask(task)}
          onAnswerTracker={answerTracker}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {header}
      <ManagerPrompt space={space} kind={of.kind} onChanged={() => void refresh()} />
      {of.kind === "home" && <SpacesMenu items={spaceItems(allTasks, directory)} directory={directory} visits={visits} onOpen={onOpenSpace} onEditLadder={onEditLadder} />}
      <CalendarCard tasks={tasks} deadlines={deadlines} today={today} onOpenTask={onOpenTask} />
      {workspace ? (
        <CurrentSprintCard workspace={workspace} projects={directory.projectsInWorkspace(workspace.id)} tasks={tasks} onOpenSprints={() => setView("sprints")} />
      ) : (
        <SprintCard
          lists={sprintLists(tasks, scope, directory, currentUserId, today)}
          today={today}
          contextOf={(task) => contextOf(task, scope, directory)}
          onOpenTask={onOpenTask}
          onComplete={(task) => void updateTask(task, statusChange("Done"))}
        />
      )}
      <QuestionsPreview groups={groups} directory={directory} onOpen={() => setView("questions")} />
      {!budgetOn ? (
        <BudgetComingSoonCard onOpen={() => onOpenBudget(null)} />
      ) : (
        budget && <BudgetPreview budget={budget} onOpen={() => onOpenBudget(of.kind === "home" ? null : of)} />
      )}
      {epicsHere && <EpicsCard {...epicsHere} tasksState={tasksState} currentUserId={currentUserId} onOpen={onOpenEpic} />}
      {of.kind !== "home" && <SpaceDesks space={of} spaceName={spaceName(of, directory)} onOpen={onOpenDesk} />}
      <ProjectCards title={of.kind === "project" ? "Programs" : "Projects"} cards={projectCards(scope, tasks, trackers, directory, today)} today={today} onOpen={onOpenSpace} />
    </ScrollView>
  );
}

/** The space's desks, once loaded; Home has none. */
function SpaceDesks({ space, spaceName: name, onOpen }: { space: DeskSpace; spaceName: string; onOpen: (desk: Desk) => void }) {
  const { desks, documents } = useDesks(space);
  return desks ? <DesksCard desks={desks} documents={documents} spaceName={name} onOpen={onOpen} /> : null;
}

/** Whether the person's role lets them see this space's budget (PERMISSIONS.md); their own spaces always. */
function canSeeBudget(of: DashboardOf, directory: TaskDirectory): boolean {
  if (of.kind === "home") return true;
  const role = of.kind === "workspace" ? directory.workspace(of.id)?.role : directory.project(of.id)?.role;
  return !role || can(role, "budget", "view");
}

/** "Home", or the Workspace's or Project's name. */
function spaceName(of: DashboardOf, directory: TaskDirectory): string {
  if (of.kind === "home") return "Home";
  return (of.kind === "workspace" ? directory.workspace(of.id)?.name : directory.project(of.id)?.name) ?? "this space";
}

interface HeaderProps {
  of: DashboardOf;
  directory: TaskDirectory;
  today: string;
  onBack?: () => void;
  onOpenWorkspace: (id: string) => void;
  switcher: ReactNode;
}

/** The wireframes' header: the date or a "PMI / Project" breadcrumb, the name with its kind badge, then the view switch. */
function Header({ of, directory, today, onBack, onOpenWorkspace, switcher }: HeaderProps) {
  const project = of.kind === "project" ? directory.project(of.id) : undefined;
  const parent = project?.workspaceId ? directory.workspace(project.workspaceId) : undefined;
  const kind = of.kind === "home" ? null : of.kind === "workspace" ? "Workspace" : project?.shared ? "Shared" : "Project";
  return (
    <View style={styles.header}>
      {onBack && <Button label="‹ Home" onPress={onBack} quiet />}
      {of.kind === "home" ? (
        <Text style={styles.above}>{new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</Text>
      ) : parent ? (
        <Text style={styles.above}>
          <Text style={styles.crumb} accessibilityRole="link" onPress={() => onOpenWorkspace(parent.id)}>
            {parent.name}
          </Text>{" "}
          / Project
        </Text>
      ) : null}
      <View style={styles.titleRow}>
        <Heading level={1} style={styles.title}>
          {spaceName(of, directory)}
        </Heading>
        {kind && <Badge label={kind} tone={ASSIGNEE_TONE} />}
      </View>
      {switcher}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  header: { paddingHorizontal: spacing.xs, gap: spacing.sm },
  above: { ...type.small, color: colors.muted },
  crumb: { color: colors.accent, textDecorationLine: "underline" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { ...type.display, color: colors.text },
});

import { useEffect, useMemo, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import { type Budget, can, type Task, type TrackerRow } from "life-dashboard-shared-types";
import {
  type DashboardScope,
  dueLabel,
  localToday,
  type OpenQuestion,
  openQuestions,
  progressOf,
  spaceItems,
  sprintLists,
  sprintTasks,
  statusChange,
  taskQuestions,
  tasksInScope,
} from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";
import { BudgetPreview } from "../dashboard/BudgetPreview";
import { CalendarCard } from "../dashboard/CalendarCard";
import { ManagerPrompt } from "../dashboard/ManagerPrompt";
import { OpenQuestions, type QuestionGroup } from "../dashboard/OpenQuestions";
import { type ProjectCard, ProjectCards } from "../dashboard/ProjectCards";
import { SpacesMenu } from "../dashboard/SpacesMenu";
import { SprintCard } from "../dashboard/SprintCard";
import { type LoadedTracker, useTrackers } from "../dashboard/useTrackers";
import { hashFor } from "../tasks/filter";
import type { TasksState } from "../tasks/useTasks";
import { budgetHash } from "./BudgetPage";
import { BudgetSection } from "./BudgetSection";

/** Whose dashboard: Home, a Workspace, a Project, or an Area (which keeps the simpler one). */
type CardsOf = { kind: "home" } | { kind: "workspace"; id: string } | { kind: "project"; id: string };
export type DashboardOf = CardsOf | { kind: "area"; id: string };

interface DashboardPageProps {
  of: DashboardOf;
  tasksState: TasksState;
  currentUserId: string | null;
  canSeeBudget: boolean;
  canEditBudget: boolean;
  onOpenTask: (taskId: string) => void;
  /** Opens the space's Manager view, with every chat. */
  onOpenChats: () => void;
}

/**
 * A space's dashboard (BUDGETS.md, Dashboards). Home, a Workspace and a
 * Project have the same cards, top to bottom: the manager prompt, the
 * spaces menu, the two-week sprint, the calendar, the budget preview,
 * project (or program) cards and open questions. An Area keeps its
 * simpler dashboard.
 */
export function DashboardPage(props: DashboardPageProps) {
  const { of } = props;
  if (of.kind === "area") return <AreaDashboard {...props} space={{ kind: "area", id: of.id }} />;
  return <SpaceDashboard {...props} of={of} />;
}

function SpaceDashboard({ of, tasksState, currentUserId, canSeeBudget, onOpenTask, onOpenChats }: DashboardPageProps & { of: CardsOf }) {
  const { allTasks, directory, updateTask, removeTask, refresh } = tasksState;
  const [error, setError] = useState<string | null>(null);
  const today = localToday();
  const space: DriveSpace = of.kind === "home" ? { kind: "home", id: "me" } : of;
  const ofId = of.kind === "home" ? "" : of.id;
  const project = of.kind === "project" ? directory.project(of.id) : undefined;

  // The trackers it reads, for programs and open questions: each shared Project's, and a Workspace's own.
  const trackerSpaces = useMemo(() => {
    const projects = of.kind === "home" ? directory.projectsByName().filter((each) => each.shared) : of.kind === "workspace" ? directory.projectsInWorkspace(of.id) : project?.shared ? [project] : [];
    const visible = projects.filter((each) => each.role && can(each.role, "programs", "view")).map((each) => ({ space: { kind: "project" as const, id: each.id }, name: each.name }));
    const workspace = of.kind === "workspace" ? directory.workspace(of.id) : undefined;
    return workspace ? [{ space: { kind: "workspace" as const, id: workspace.id }, name: workspace.name }, ...visible] : visible;
  }, [of.kind, ofId, directory, project]);
  const { trackers, reload: reloadTrackers } = useTrackers(trackerSpaces);

  const programs = useMemo(() => programsOf(trackers.find((tracker) => tracker.space.kind === "project" && tracker.space.id === project?.id)), [trackers, project]);
  const scope: DashboardScope = of.kind === "project" ? { kind: "project", id: of.id, programs } : of;
  const tasks = tasksInScope(allTasks, scope, directory);
  const contextOf = (task: Task) =>
    of.kind === "project"
      ? (programs.find((program) => program.id === task.programId)?.name ?? project?.name ?? "")
      : directory.projectName(task) ?? (directory.areaNames(task).join(", ") || "Not filed");
  const budget = useSpaceBudget(space, canSeeBudget);

  async function answerTracker(where: DriveSpace, question: OpenQuestion, answer: string): Promise<boolean> {
    const row = trackers.find((tracker) => tracker.space.kind === where.kind && tracker.space.id === where.id)?.rows.find((each) => each.id === question.rowId);
    const line = `${question.column}: ${answer}`;
    try {
      // The row's one place for the client's answers; the manager folds them in (TRACKER.md).
      await api.updateTrackerRow(where, question.rowId, { clientAnswer: row?.clientAnswer ? `${row.clientAnswer}\n${line}` : line });
      await reloadTrackers();
      setError(null);
      return true;
    } catch (answerError) {
      setError(`Couldn't save the answer: ${messageOf(answerError)}`);
      return false;
    }
  }

  return (
    <div className="dashboard-grid">
      <div className="dashboard-wide">
        <ManagerPrompt space={space} kind={of.kind} shared={of.kind !== "home"} currentUserId={currentUserId} onOpenChats={onOpenChats} onChanged={() => void refresh()} />
        <SpacesMenu items={spaceItems(allTasks, directory)} directory={directory} current={of.kind === "home" ? undefined : of} />
        {error && <p className="status error">{error}</p>}
      </div>
      <div className="dashboard-main">
        <SprintCard
          lists={sprintLists(sprintTasks(tasks, directory, today), scope, directory, currentUserId)}
          today={today}
          contextOf={contextOf}
          onOpenTask={onOpenTask}
          onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
        />
        <ProjectCards title={of.kind === "project" ? "Programs" : "Projects"} cards={projectCardsOf(of, tasks, trackers, programs, directory, today)} today={today} />
        <OpenQuestions
          groups={questionGroupsOf(of, tasks, trackers, today)}
          directory={directory}
          today={today}
          onUpdateTask={(taskId, fields) => void updateTask(taskId, fields)}
          onRemoveTask={(taskId) => void removeTask(taskId)}
          onAnswerTracker={answerTracker}
        />
      </div>
      <div className="dashboard-side">
        <CalendarCard tasks={tasks} today={today} onOpenTask={onOpenTask} />
        {budget && <BudgetPreview budget={budget} href={budgetHash(of.kind === "home" ? null : of)} />}
      </div>
    </div>
  );
}

/** The space's budget, for people who can see it. */
function useSpaceBudget(space: DriveSpace, canSee: boolean): Budget | null {
  const [budget, setBudget] = useState<Budget | null>(null);
  useEffect(() => {
    let current = true;
    setBudget(null);
    if (canSee) api.budget(space).then((loaded) => current && setBudget(loaded), () => undefined);
    return () => {
      current = false;
    };
  }, [space.kind, space.id, canSee]);
  return budget;
}

function programsOf(tracker: LoadedTracker | undefined): { id: string; name: string }[] {
  return (tracker?.rows ?? []).filter((row) => row.tab === "programs").map((row) => ({ id: row.id, name: row.cells.name ?? "Program" }));
}

/** What's Next's questions first, then one group per tracker ("From the project" on a Project). */
function questionGroupsOf(of: CardsOf, tasks: Task[], trackers: LoadedTracker[], today: string): QuestionGroup[] {
  return [
    { key: "whats-next", label: "From What’s Next", questions: taskQuestions(tasks, today).map((question) => ({ kind: "task" as const, question })) },
    ...trackers.map((tracker) => ({
      key: `${tracker.space.kind}/${tracker.space.id}`,
      label: of.kind === "project" ? "From the project" : tracker.name,
      questions: openQuestions(tracker.rows).map((question) => ({ kind: "tracker" as const, space: tracker.space, question })),
    })),
  ];
}

/** Projects on Home (those with open tasks) and a Workspace; programs on a Project. */
function projectCardsOf(of: CardsOf, tasks: Task[], trackers: LoadedTracker[], programs: { id: string; name: string }[], directory: TasksState["directory"], today: string): ProjectCard[] {
  const rowsOf = (kind: "project", id: string): TrackerRow[] => trackers.find((tracker) => tracker.space.kind === kind && tracker.space.id === id)?.rows ?? [];
  if (of.kind === "project") {
    const rows = rowsOf("project", of.id);
    return programs.map((program) => ({
      key: program.id,
      name: program.name,
      detail: "Program",
      progress: progressOf(tasks.filter((task) => task.programId === program.id), today),
      openQuestions: openQuestions(rows.filter((row) => row.id === program.id)).length,
      // A program's dashboard is in its row's panel, on the tracker.
      href: hashFor({ kind: "project", id: of.id }),
    }));
  }
  const projects = of.kind === "workspace" ? directory.projectsInWorkspace(of.id) : directory.projectsByName();
  return projects
    .map((each) => {
      const workspace = each.workspaceId ? directory.workspace(each.workspaceId) : undefined;
      return {
        key: each.id,
        name: each.name,
        detail: of.kind === "workspace" ? "Project" : (workspace?.name ?? (each.shared ? "Shared project" : "Project")),
        progress: progressOf(tasks.filter((task) => task.projectId === each.id), today),
        openQuestions: openQuestions(rowsOf("project", each.id)).length,
        href: hashFor({ kind: "project", id: each.id }),
      };
    })
    .filter((card) => of.kind === "workspace" || card.progress.total > card.progress.done);
}

const UPCOMING = 5;

/** An Area's dashboard: where its tasks stand, what's due next, and its budget. */
function AreaDashboard({ space, tasksState, canSeeBudget, canEditBudget, onOpenTask }: DashboardPageProps & { space: DriveSpace }) {
  const { tasks: own, directory } = tasksState;
  const today = localToday();
  const tasks = own.filter((task) => directory.effectiveAreaIds(task).includes(space.id));
  const open = tasks.filter((task) => !task.completed);
  const labelled = open.filter((task) => task.deadline).map((task) => ({ task, due: dueLabel(task.deadline as string, today) }));
  const overdue = labelled.filter(({ due }) => due.urgency === "overdue").length;
  const upcoming = labelled.sort((a, b) => (a.task.deadline as string).localeCompare(b.task.deadline as string)).slice(0, UPCOMING);

  return (
    <div className="dashboard">
      <section className="dashboard-tasks" aria-label="Tasks">
        <dl className="dashboard-stats">
          <div>
            <dt>Open</dt>
            <dd>{open.length}</dd>
          </div>
          <div className={overdue > 0 ? "overdue" : undefined}>
            <dt>Overdue</dt>
            <dd>{overdue}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>{tasks.length - open.length}</dd>
          </div>
        </dl>
        {upcoming.length > 0 && (
          <>
            <h3>Due next</h3>
            <ul className="dashboard-due">
              {upcoming.map(({ task, due }) => (
                <li key={task.id}>
                  <button type="button" className="link-button" onClick={() => onOpenTask(task.id)}>
                    {task.name}
                  </button>
                  <span className={`badge due ${due.urgency}`}>{due.label}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {canSeeBudget && <BudgetSection space={space} canEdit={canEditBudget} onOpenTask={onOpenTask} />}
    </div>
  );
}

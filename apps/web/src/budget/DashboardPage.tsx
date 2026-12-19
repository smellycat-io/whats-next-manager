import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { Budget } from "life-dashboard-shared-types";
import { contextOf, dueLabel, localToday, projectCards, spaceItems, sprintLists, sprintTasks, statusChange } from "life-dashboard-task-rules";
import { api } from "../api";
import { BudgetPreview } from "../dashboard/BudgetPreview";
import { CalendarCard } from "../dashboard/CalendarCard";
import { ManagerPrompt } from "../dashboard/ManagerPrompt";
import { QuestionsPreview } from "../dashboard/OpenQuestions";
import { type CardsOf, useSpaceQuestions } from "../dashboard/useSpaceQuestions";
import { AddProgramForm } from "../dashboard/AddProgramForm";
import { ProjectCards } from "../dashboard/ProjectCards";
import { AddProjectToWorkspace } from "../tasks/AddProjectToWorkspace";
import { SpacesMenu } from "../dashboard/SpacesMenu";
import { ChatCard } from "../dashboard/ChatCard";
import { SprintCard } from "../dashboard/SprintCard";
import type { TasksState } from "../tasks/useTasks";
import { budgetHash } from "./BudgetPage";
import { BudgetSection } from "./BudgetSection";
import { BudgetComingSoonCard } from "./ComingSoon";
import { usePreview } from "../previews/Previews";
import { Heading } from "../layout/Heading";

/** Whose dashboard: Home, a Workspace, a Project, or an Area (which keeps the simpler one). */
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
  /** Opens the space's Questions view. */
  onOpenQuestions: () => void;
  /** Whether the person may add Projects (on a Workspace) or programs (on a shared Project's tracker) here. */
  canAddProjects?: boolean;
  canAddPrograms?: boolean;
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

function SpaceDashboard({ of, tasksState, currentUserId, canSeeBudget, onOpenTask, onOpenChats, onOpenQuestions, canAddProjects, canAddPrograms }: DashboardPageProps & { of: CardsOf }) {
  const { allTasks, directory, updateTask, refresh, createProject } = tasksState;
  const today = localToday();
  const space: DriveSpace = of.kind === "home" ? { kind: "home", id: "me" } : of;
  const { scope, tasks, trackers, groups, error, reloadTrackers } = useSpaceQuestions(of, tasksState);
  const workspace = of.kind === "workspace" ? directory.workspace(of.id) : undefined;
  const add =
    workspace && canAddProjects
      ? {
          label: "Add project",
          form: (close: () => void) => (
            <AddProjectToWorkspace workspace={workspace} directory={directory} createProject={createProject} onMoved={() => void refresh()} onClose={close} />
          ),
        }
      : of.kind === "project" && canAddPrograms
        ? { label: "Add program", form: (close: () => void) => <AddProgramForm space={of} onAdded={reloadTrackers} onClose={close} /> }
        : undefined;
  const budgetOn = usePreview("budget");
  const budget = useSpaceBudget(space, budgetOn && canSeeBudget);

  return (
    <div className="dashboard-grid">
      <div className="dashboard-wide">
        <ManagerPrompt space={space} kind={of.kind} shared={of.kind !== "home"} currentUserId={currentUserId} onOpenChats={onOpenChats} onChanged={() => void refresh()} />
        {of.kind === "home" && <SpacesMenu items={spaceItems(allTasks, directory)} directory={directory} />}
        {error && <p className="status error">{error}</p>}
      </div>
      <div className="dashboard-main">
        <SprintCard
          lists={sprintLists(sprintTasks(tasks, directory, today), scope, directory, currentUserId)}
          today={today}
          contextOf={(task) => contextOf(task, scope, directory)}
          onOpenTask={onOpenTask}
          onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
        />
        <QuestionsPreview groups={groups} directory={directory} onOpen={onOpenQuestions} />
        <ProjectCards title={of.kind === "project" ? "Programs" : "Projects"} cards={projectCards(scope, tasks, trackers, directory, today)} today={today} add={add} />
      </div>
      <div className="dashboard-side">
        <CalendarCard tasks={tasks} today={today} onOpenTask={onOpenTask} />
        {!budgetOn ? <BudgetComingSoonCard /> : budget && <BudgetPreview budget={budget} href={budgetHash(of.kind === "home" ? null : of)} />}
        <ChatCard of={of} directory={directory} currentUserId={currentUserId} />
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

const UPCOMING = 5;

/** An Area's dashboard: where its tasks stand, what's due next, and its budget. */
function AreaDashboard({ space, tasksState, canSeeBudget, canEditBudget, onOpenTask }: DashboardPageProps & { space: DriveSpace }) {
  const { tasks: own, directory } = tasksState;
  const budgetOn = usePreview("budget");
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
            <Heading level={3}>Due next</Heading>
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
      {!budgetOn ? <BudgetComingSoonCard /> : canSeeBudget && <BudgetSection space={space} canEdit={canEditBudget} onOpenTask={onOpenTask} />}
    </div>
  );
}

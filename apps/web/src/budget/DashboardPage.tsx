import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { Budget, CalendarDeadline } from "life-dashboard-shared-types";
import { contextOf, localToday, mayEditDesks, projectCards, spaceItems, sprintLists, statusChange } from "life-dashboard-task-rules";
import { api } from "../api";
import { BudgetPreview } from "../dashboard/BudgetPreview";
import { CalendarCard } from "../dashboard/CalendarCard";
import { ManagerPrompt } from "../dashboard/ManagerPrompt";
import { QuestionsPreview } from "../dashboard/OpenQuestions";
import { type CardsOf, useSpaceQuestions } from "../dashboard/useSpaceQuestions";
import { AddProgramForm } from "../dashboard/AddProgramForm";
import { AddProjectToArea } from "../dashboard/AddProjectToArea";
import { FileHereTile } from "../dashboard/FileHereTile";
import { ProjectCards } from "../dashboard/ProjectCards";
import { AddProjectToWorkspace } from "../tasks/AddProjectToWorkspace";
import { SpacesMenu } from "../dashboard/SpacesMenu";
import { DesksCard } from "../desks/DesksCard";
import { ChatCard } from "../dashboard/ChatCard";
import { SprintCard } from "../dashboard/SprintCard";
import { SprintDashboard } from "../dashboard/SprintDashboard";
import type { TasksState } from "../tasks/useTasks";
import { budgetHash } from "./BudgetPage";
import { BudgetComingSoonCard, GoalsComingSoonCard } from "./ComingSoon";
import { usePreview } from "../previews/Previews";

interface DashboardPageProps {
  of: CardsOf;
  tasksState: TasksState;
  currentUserId: string | null;
  canSeeBudget: boolean;
  onOpenTask: (taskId: string) => void;
  /** Opens the space's Manager view, with every chat. */
  onOpenChats: () => void;
  /** Opens the space's Questions view. */
  onOpenQuestions: () => void;
  /** Opens a Workspace's sprint calendar (SPRINTS.md). */
  onOpenSprints?: () => void;
  /** Opens the page's List; on a Project, on its Epics side with `epics`. */
  onOpenList?: (side?: "epics") => void;
  /** Opens planning on a Workspace Project's List, for someone who can edit its tasks (SPRINT-PLANNING.md). */
  onPlanSprint?: (startDate: string) => void;
  /** Whether the person may add Projects (on a Workspace) or programs (on a shared Project's tracker) here. */
  canAddProjects?: boolean;
  canAddPrograms?: boolean;
}

/**
 * A space's dashboard (BUDGETS.md, Dashboards). Home and a Project outside
 * a Workspace have the manager prompt, the spaces menu (Desks on a
 * Project, DESKS.md), the two-week sprint, open questions, project (or
 * program) cards, the calendar, the budget preview and the chat. An Area
 * (AREAS.md, Dashboard) puts what's filed under it at the top, has Goals
 * and habits in place of open questions, and no chat. A Workspace and its
 * Projects follow the Workspace's sprint instead (Sprint dashboards).
 */
export function DashboardPage({ of, tasksState, currentUserId, canSeeBudget, onOpenTask, onOpenChats, onOpenQuestions, onOpenSprints, onOpenList, onPlanSprint, canAddProjects, canAddPrograms }: DashboardPageProps) {
  const { allTasks, directory, updateTask, refresh, createProject, showProject, showWorkspace } = tasksState;
  const today = localToday();
  const space: DriveSpace = of.kind === "home" ? { kind: "home", id: "me" } : of;
  const { scope, tasks, trackers, groups, error, reloadTrackers } = useSpaceQuestions(of, tasksState);
  const workspace = of.kind === "workspace" ? directory.workspace(of.id) : undefined;
  const area = of.kind === "area" ? directory.area(of.id) : undefined;
  const project = of.kind === "project" ? directory.project(of.id) : undefined;
  // The Workspace whose fixed sprint the page follows: its own, or its Project's.
  const sprintWorkspace = workspace ?? (project?.shared && project.workspaceId ? directory.workspace(project.workspaceId) : undefined);
  const add = area
    ? { label: "Add project", form: () => <AddProjectToArea area={area} createProject={createProject} /> }
    : workspace && canAddProjects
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
  const deadlines = useCalendarDeadlines(space);
  const cards = (
    <ProjectCards
      title={area ? `In ${area.name}` : of.kind === "project" ? "Programs" : "Projects"}
      cards={projectCards(scope, tasks, trackers, directory, today)}
      today={today}
      add={add}
      tile={area && <FileHereTile area={area} directory={directory} onProjectFiled={showProject} onWorkspaceFiled={showWorkspace} />}
    />
  );

  const manager = <ManagerPrompt space={space} kind={of.kind} shared={of.kind === "workspace" || of.kind === "project"} currentUserId={currentUserId} onOpenChats={onOpenChats} onChanged={() => void refresh()} />;
  const desks = (of.kind === "workspace" || of.kind === "project") && (
    <DesksCard space={{ kind: of.kind, id: of.id }} spaceName={(workspace?.name ?? project?.name) ?? ""} canEdit={mayEditDesks({ kind: of.kind, id: of.id }, directory)} />
  );
  const questions = <QuestionsPreview groups={groups} directory={directory} onOpen={onOpenQuestions} />;
  const budgetCard = !budgetOn ? <BudgetComingSoonCard /> : budget && <BudgetPreview budget={budget} href={budgetHash(of.kind === "home" ? null : of)} />;
  const chat = !area && <ChatCard of={of} directory={directory} currentUserId={currentUserId} />;

  if (sprintWorkspace && (of.kind === "workspace" || of.kind === "project")) {
    return (
      <>
        {error && <p className="status error">{error}</p>}
        <SprintDashboard
          of={{ kind: of.kind, id: of.id }}
          workspace={sprintWorkspace}
          tasks={tasks}
          tasksState={tasksState}
          currentUserId={currentUserId}
          cards={{
            manager,
            questions,
            projects: cards,
            desks,
            calendar: (sprint) => <CalendarCard tasks={tasks} deadlines={deadlines} today={today} onOpenTask={onOpenTask} sprint={sprint} />,
            chat,
            budget: budgetCard,
          }}
          onOpenTask={onOpenTask}
          onOpenList={() => onOpenList?.()}
          onOpenSprints={() => onOpenSprints?.()}
          onPlanSprint={onPlanSprint}
          onSeeEpics={() => onOpenList?.("epics")}
        />
      </>
    );
  }

  return (
    <div className="dashboard-grid">
      <div className="dashboard-wide">
        {manager}
        {of.kind === "home" && <SpacesMenu items={spaceItems(allTasks, directory)} directory={directory} />}
        {desks}
        {error && <p className="status error">{error}</p>}
        {area && cards}
      </div>
      <div className="dashboard-main">
        <SprintCard
          lists={sprintLists(tasks, scope, directory, currentUserId, today)}
          today={today}
          contextOf={(task) => contextOf(task, scope, directory)}
          onOpenTask={onOpenTask}
          onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
        />
        {area ? (
          <GoalsComingSoonCard />
        ) : (
          <>
            {questions}
            {cards}
          </>
        )}
      </div>
      <div className="dashboard-side">
        <CalendarCard tasks={tasks} deadlines={deadlines} today={today} onOpenTask={onOpenTask} />
        {budgetCard}
        {chat}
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

/** The calendar's deadlines: Home's every one, or the space's own. None while loading or if they can't be. */
function useCalendarDeadlines(space: DriveSpace): CalendarDeadline[] {
  const [deadlines, setDeadlines] = useState<CalendarDeadline[]>([]);
  useEffect(() => {
    let current = true;
    setDeadlines([]);
    api.calendarDeadlines(space).then((loaded) => current && setDeadlines(loaded), () => undefined);
    return () => {
      current = false;
    };
  }, [space.kind, space.id]);
  return deadlines;
}

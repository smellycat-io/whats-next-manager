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
import { CurrentSprintCard } from "../dashboard/CurrentSprintCard";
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
  /** Whether the person may add Projects (on a Workspace) or programs (on a shared Project's tracker) here. */
  canAddProjects?: boolean;
  canAddPrograms?: boolean;
}

/**
 * A space's dashboard (BUDGETS.md, Dashboards). Home, a Workspace and a
 * Project have the same cards: the manager prompt, the spaces menu (a
 * Workspace's and Project's Desks in its place, DESKS.md), the
 * two-week sprint (on a Workspace, its current sprint, SPRINTS.md), open questions, project (or program) cards, the
 * calendar, the budget preview and the chat. An Area (AREAS.md,
 * Dashboard) puts what's filed under it at the top, has Goals and habits
 * in place of open questions, and no chat.
 */
export function DashboardPage({ of, tasksState, currentUserId, canSeeBudget, onOpenTask, onOpenChats, onOpenQuestions, onOpenSprints, canAddProjects, canAddPrograms }: DashboardPageProps) {
  const { allTasks, directory, updateTask, refresh, createProject, showProject, showWorkspace } = tasksState;
  const today = localToday();
  const space: DriveSpace = of.kind === "home" ? { kind: "home", id: "me" } : of;
  const { scope, tasks, trackers, groups, error, reloadTrackers } = useSpaceQuestions(of, tasksState);
  const workspace = of.kind === "workspace" ? directory.workspace(of.id) : undefined;
  const area = of.kind === "area" ? directory.area(of.id) : undefined;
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

  return (
    <div className="dashboard-grid">
      <div className="dashboard-wide">
        <ManagerPrompt space={space} kind={of.kind} shared={of.kind === "workspace" || of.kind === "project"} currentUserId={currentUserId} onOpenChats={onOpenChats} onChanged={() => void refresh()} />
        {of.kind === "home" && <SpacesMenu items={spaceItems(allTasks, directory)} directory={directory} />}
        {(of.kind === "workspace" || of.kind === "project") && (
          <DesksCard space={{ kind: of.kind, id: of.id }} spaceName={(of.kind === "workspace" ? workspace?.name : directory.project(of.id)?.name) ?? ""} canEdit={mayEditDesks({ kind: of.kind, id: of.id }, directory)} />
        )}
        {error && <p className="status error">{error}</p>}
        {area && cards}
      </div>
      <div className="dashboard-main">
        {workspace && onOpenSprints ? (
          <CurrentSprintCard workspace={workspace} projects={directory.projectsInWorkspace(workspace.id)} tasks={tasks} onOpenSprints={onOpenSprints} />
        ) : (
          <SprintCard
            lists={sprintLists(tasks, scope, directory, currentUserId, today)}
            today={today}
            contextOf={(task) => contextOf(task, scope, directory)}
            onOpenTask={onOpenTask}
            onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
          />
        )}
        {area ? (
          <GoalsComingSoonCard />
        ) : (
          <>
            <QuestionsPreview groups={groups} directory={directory} onOpen={onOpenQuestions} />
            {cards}
          </>
        )}
      </div>
      <div className="dashboard-side">
        <CalendarCard tasks={tasks} deadlines={deadlines} today={today} onOpenTask={onOpenTask} />
        {!budgetOn ? <BudgetComingSoonCard /> : budget && <BudgetPreview budget={budget} href={budgetHash(of.kind === "home" ? null : of)} />}
        {!area && <ChatCard of={of} directory={directory} currentUserId={currentUserId} />}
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

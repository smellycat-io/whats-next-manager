import type { ReactNode } from "react";
import type { Task, Workspace } from "life-dashboard-shared-types";
import { MY_TASKS, filterKey, inPlaceOrder, inSprint, isYours, placeKey, rangeLabel, sortTasks, sprintEpics, statusChange, withManualOrder } from "life-dashboard-task-rules";
import { usePlaceOrders, useSprintDashboard } from "life-dashboard-app-hooks";
import { api } from "../api";
import { hashFor } from "../tasks/filter";
import type { TasksState } from "../tasks/useTasks";
import { useTaskOrders } from "../tasks/useTaskOrders";
import { useTeamSpots } from "../tasks/useTeamSpots";
import { SprintEpicsCard } from "./SprintEpicsCard";
import { SprintTasksCard } from "./SprintTasksCard";
import { ThisSprintCard } from "./ThisSprintCard";

interface SprintDashboardProps {
  of: { kind: "workspace" | "project"; id: string };
  workspace: Workspace;
  /** The page's tasks. */
  tasks: Task[];
  tasksState: TasksState;
  currentUserId: string | null;
  /** The cards that only move here: each takes its place in the two columns. */
  cards: { manager: ReactNode; questions: ReactNode; projects: ReactNode; desks: ReactNode; calendar: (sprint: { days: string[]; label: string }) => ReactNode; chat: ReactNode; budget: ReactNode };
  onOpenTask: (taskId: string) => void;
  onOpenList: () => void;
  onOpenSprints: () => void;
  /** A Project's planning on its List, for someone who can edit tasks. */
  onPlanSprint?: (startDate: string) => void;
  /** A Project's List, on its Epics side. */
  onSeeEpics: () => void;
}

/**
 * The Workspace and Project dashboards (BUDGETS.md, Sprint dashboards),
 * on the Workspace's fixed sprint. The main column has This sprint, Tasks
 * this sprint, Epics in this sprint, the Projects (a Project's programs)
 * and Desks; the side has the manager, open questions, the calendar, the
 * chat and the budget.
 */
export function SprintDashboard({ of, workspace, tasks, tasksState, currentUserId, cards, onOpenTask, onOpenList, onOpenSprints, onPlanSprint, onSeeEpics }: SprintDashboardProps) {
  const { allTasks, directory, updateTask } = tasksState;
  const onProject = of.kind === "project";
  const projects = onProject ? [directory.project(of.id)].flatMap((project) => (project ? [project] : [])) : directory.projectsInWorkspace(workspace.id);
  const { sprint, planning, days, sprints, epics, nameOf, error } = useSprintDashboard(
    api,
    workspace,
    projects.map((project) => project.id),
  );
  const taskOrders = useTaskOrders();
  const open = inSprint(tasks, sprint);
  const teamSpots = useTeamSpots(!onProject, open, directory);
  const placeOrders = usePlaceOrders(api, onProject ? [of.id] : []);
  const yours = (task: Task) => isYours(task, directory, currentUserId);
  // The team's order on a Project; on a Workspace, My tasks' order, as its List shows it.
  const sprintKey = placeKey({ kind: "sprint", start: sprint.start });
  const all = onProject ? inPlaceOrder(tasks, sprintKey, placeOrders.ordersOf(of.id)[sprintKey]) : teamSpots.fill(sortTasks(open, "priority", directory));
  const mine = onProject ? all.filter(yours) : teamSpots.fill(withManualOrder(sortTasks(open.filter(yours), "priority", directory), taskOrders.orders[filterKey(MY_TASKS)]));
  const onEpics = sprintEpics(epics ?? [], (epic) => !onProject || epic.projectId === of.id, tasks, allTasks, sprint, directory);
  const ownerName = (userId: string) => (userId === currentUserId ? "You" : nameOf(userId));

  return (
    <div className="dashboard-grid">
      <div className="dashboard-main">
        {error && <p className="status error">{error}</p>}
        <ThisSprintCard
          sprint={sprint}
          planning={planning}
          projects={projects.map((project) => ({ id: project.id, name: project.name, tasks: tasks.filter((task) => task.projectId === project.id), sprint: sprints.get(project.id)?.get(sprint.start) }))}
          nameOf={nameOf}
          {...(onProject
            ? { project: { onOpenList, onPlan: onPlanSprint && (() => onPlanSprint(sprint.start)) } }
            : { workspace: { onOpenSprints, onOpenProject: (projectId: string) => (window.location.hash = hashFor({ kind: "project", id: projectId })) } })}
        />
        <SprintTasksCard
          yours={mine}
          all={all}
          allTasks={allTasks}
          directory={directory}
          currentUserId={currentUserId}
          showProject={!onProject}
          onOpenTask={onOpenTask}
          onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
          onOpenList={onOpenList}
        />
        {epics !== null && (
          <SprintEpicsCard
            epics={onEpics}
            directory={directory}
            ownerName={ownerName}
            where={onProject ? { project: projects[0]?.name ?? "" } : { workspace: workspace.name }}
            onOpenTask={onOpenTask}
            onSeeAll={onProject ? onSeeEpics : undefined}
          />
        )}
        {cards.projects}
        {cards.desks}
      </div>
      <div className="dashboard-side">
        {cards.manager}
        {cards.questions}
        {cards.calendar({ days, label: `${planning ? "Next sprint" : "This sprint"} · ${rangeLabel(sprint.start, sprint.end)}` })}
        {cards.chat}
        {cards.budget}
      </div>
    </div>
  );
}

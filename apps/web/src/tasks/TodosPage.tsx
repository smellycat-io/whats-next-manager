import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { TaskStatus } from "life-dashboard-shared-types";
import { DashboardPage, type DashboardOf } from "../budget/DashboardPage";
import { DrivePage } from "../drive/DrivePage";
import { ManagerPage } from "../manager/ManagerPage";
import { StartMeetingButton } from "../meetings/StartMeetingButton";
import { TrackerPage } from "../tracker/TrackerPage";
import { usePreview } from "../previews/Previews";
import { accessFor } from "../projects/access";
import { AreaPanel } from "../projects/AreaPanel";
import { ProjectPanel } from "../projects/ProjectPanel";
import { WorkspacePanel } from "../projects/WorkspacePanel";
import { AddProjectToWorkspace } from "./AddProjectToWorkspace";
import { AddTaskForm } from "./AddTaskForm";
import { FilingCheck } from "./FilingCheck";
import { filterTitle, hashFor, matchesFilter, type TaskFilter } from "./filter";
import { KanbanBoard } from "./KanbanBoard";
import { statusChange } from "life-dashboard-task-rules";
import { TaskList } from "./TaskList";
import { TaskPanel } from "./TaskPanel";
import type { TasksState } from "./useTasks";

type View = "dashboard" | "list" | "kanban" | "tracker" | "documents" | "manager";

interface TodosPageProps {
  tasksState: TasksState;
  /** Narrows the views to one Area or project; the form and task panel still see every task. */
  filter: TaskFilter;
  currentUserId: string | null;
}

/** The To-Dos tab: add tasks, switch between List and Kanban, open one for its progress. */
export function TodosPage({ tasksState, filter, currentUserId }: TodosPageProps) {
  const { tasks, allTasks, directory, loading, error, addTask, updateTask, createProject, showProject, showWorkspace, showArea, refresh } = tasksState;
  const budgetOn = usePreview("budget");
  const [view, setView] = useState<View>("kanban");
  const [adding, setAdding] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // A settings panel belongs to the page it was opened on.
  const page = hashFor(filter);
  useEffect(() => setSettingsOpen(false), [page]);
  // Only a space's page has Documents and a manager; leaving one goes back to its tasks.
  const space: DriveSpace | null = filter.kind === "area" || filter.kind === "project" || filter.kind === "workspace" ? { kind: filter.kind, id: filter.id } : null;
  // The project or Workspace being viewed, if the page is narrowed to one.
  const project = filter.kind === "project" ? directory.project(filter.id) : undefined;
  const workspace = filter.kind === "workspace" ? directory.workspace(filter.id) : undefined;
  const area = filter.kind === "area" ? directory.area(filter.id) : undefined;
  // A Workspace and its shared Projects have a project tracker (TRACKER.md), which their pages open on.
  const hasTracker = Boolean(workspace || project?.shared);
  useEffect(() => {
    // A Workspace's and a project's page open on its dashboard (BUDGETS.md, Dashboards).
    if (workspace || project) setView("dashboard");
    else setView((current) => (["documents", "manager", "dashboard"].includes(current) && !space) || current === "tracker" ? "kanban" : current);
  }, [page, hasTracker]);
  // A shared Project's or Workspace's page shows all its tasks, by
  // in-project priority with no one's ladder (COLLABORATION.md); every
  // other view shows the user's own.
  const shownTasks =
    project?.shared || workspace
      ? allTasks.filter((task) => matchesFilter(task, filter, directory)).map((task) => ({ ...task, priorityLevelId: null }))
      : tasks.filter((task) => matchesFilter(task, filter, directory));
  const selectedTask = allTasks.find((task) => task.id === selectedTaskId) ?? null;
  // What the caller's role allows here, by section (PERMISSIONS.md); their own spaces allow everything.
  const may = accessFor(workspace ? workspace.role : project?.shared ? project.role : null);
  // A Workspace's tasks are added on one of its Projects' pages.
  // On a Workspace page a task goes into one of its Projects, picked in the form.
  const workspaceProjects = workspace ? directory.projectsInWorkspace(workspace.id).filter((candidate) => accessFor(candidate.role)("tasks", "edit")) : undefined;
  const canAdd = workspace ? (workspaceProjects?.length ?? 0) > 0 : may("tasks", "edit");
  const showingDashboard = view === "dashboard" && space !== null;
  const showingDocuments = view === "documents" && space !== null;
  const showingManager = view === "manager" && space !== null && may("manager", "view");
  const showingTracker = view === "tracker" && hasTracker && space !== null;
  const projectPanelOpen = settingsOpen && project !== undefined;
  const workspacePanelOpen = settingsOpen && workspace !== undefined;
  const areaPanelOpen = settingsOpen && area !== undefined;

  const moveTask = (taskId: string, status: TaskStatus) => void updateTask(taskId, statusChange(status));
  // One side panel at a time: opening a task closes the project's settings, and the other way round.
  const selectTask = (taskId: string | null) => {
    setSelectedTaskId(taskId);
    if (taskId) setSettingsOpen(false);
  };
  const viewProps = { tasks: shownTasks, directory, selectedTaskId, onSelect: selectTask };

  return (
    <div className={`todos${selectedTask || projectPanelOpen || workspacePanelOpen || areaPanelOpen ? " with-panel" : ""}`}>
      <div className="todos-main">
        <header className="page-header">
          <h1>
            {filterTitle(filter, directory)}
            {project?.shared && <span className="shared-badge">Shared</span>}
            {workspace && <span className="shared-badge">Workspace</span>}
          </h1>
          {(project || workspace || area) && (
            <button
              type="button"
              className="quiet"
              aria-expanded={settingsOpen}
              onClick={() => {
                setSettingsOpen((open) => !open);
                setSelectedTaskId(null);
              }}
            >
              {workspace ? "Workspace settings" : area ? "Area settings" : "Project settings"}
            </button>
          )}
          {workspace && may("tasks", "edit") && <StartMeetingButton workspaceId={workspace.id} />}
          {project?.workspaceId && may("tasks", "edit") && <StartMeetingButton workspaceId={project.workspaceId} projectId={project.id} />}
          <div className="view-switch" role="group" aria-label="View">
            {space && (
              <button type="button" aria-pressed={view === "dashboard"} onClick={() => setView("dashboard")}>
                Dashboard
              </button>
            )}
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              List
            </button>
            <button type="button" aria-pressed={view === "kanban"} onClick={() => setView("kanban")}>
              Kanban
            </button>
            {hasTracker && (
              <button type="button" aria-pressed={view === "tracker"} onClick={() => setView("tracker")}>
                Tracker
              </button>
            )}
            {space && (
              <button type="button" aria-pressed={view === "documents"} onClick={() => setView("documents")}>
                Documents
              </button>
            )}
            {space && may("manager", "view") && (
              <button type="button" aria-pressed={view === "manager"} onClick={() => setView("manager")}>
                Manager
              </button>
            )}
          </div>
        </header>
        {showingDashboard || showingDocuments || showingManager || showingTracker ? null : !canAdd ? null : adding ? (
          <AddTaskForm
            directory={directory}
            tasks={allTasks}
            sharedProject={project?.shared ? project : undefined}
            projectChoices={workspaceProjects}
            onAdd={async (task, placement) => {
              const added = await addTask(task, placement);
              if (added) setAdding(false);
              return added;
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button type="button" className="add-task-toggle" onClick={() => setAdding(true)}>
            + Add to-do
          </button>
        )}
        {workspace && may("projects", "edit") && !showingDocuments && !showingManager && (
          <AddProjectToWorkspace key={`add-project:${page}`} workspace={workspace} directory={directory} createProject={createProject} onMoved={() => void refresh()} />
        )}
        {error && <p className="status error">{error}</p>}
        {!showingDashboard && !showingDocuments && !showingManager && !showingTracker && <FilingCheck tasks={shownTasks} directory={directory} onUpdate={(taskId, fields) => void updateTask(taskId, fields)} />}
        {showingDashboard ? (
          <DashboardPage
            key={`dashboard:${page}`}
            of={space as DashboardOf}
            tasksState={tasksState}
            currentUserId={currentUserId}
            canSeeBudget={may("budget", "view")}
            canEditBudget={may("budget", "edit")}
            onOpenTask={selectTask}
            onOpenChats={() => setView("manager")}
          />
        ) : showingTracker ? (
          <TrackerPage
            key={`tracker:${page}`}
            space={space}
            name={filterTitle(filter, directory)}
            canEdit={may("programs", "edit")}
            canSeeBudget={budgetOn && may("budget", "view")}
            canEditBudget={may("budget", "edit")}
            taskProjectId={project?.shared ? project.id : undefined}
            moveProjects={workspace ? directory.projectsInWorkspace(workspace.id) : undefined}
            onTasksMade={() => void refresh()}
          />
        ) : showingDocuments ? (
          <DrivePage key={`documents:${page}`} space={space} canEdit={may("documents", "edit")} />
        ) : showingManager ? (
          <ManagerPage
            key={`manager:${page}`}
            space={space}
            shared={Boolean(project?.shared || workspace)}
            canAsk={may("manager", "edit")}
            canChooseModel={may("settings", "edit")}
            currentUserId={currentUserId}
            onChanged={() => void refresh()}
          />
        ) : loading ? (
          <p className="empty">Loading…</p>
        ) : view === "list" ? (
          <TaskList {...viewProps} onComplete={(taskId) => moveTask(taskId, "Done")} />
        ) : (
          <KanbanBoard {...viewProps} onMove={moveTask} />
        )}
      </div>
      {projectPanelOpen && (
        <ProjectPanel
          key={project.id}
          project={project}
          directory={directory}
          currentUserId={currentUserId}
          onSaved={showProject}
          onMoved={refresh}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {workspacePanelOpen && (
        <WorkspacePanel
          key={workspace.id}
          workspace={workspace}
          directory={directory}
          currentUserId={currentUserId}
          onSaved={showWorkspace}
          onChanged={refresh}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {areaPanelOpen && (
        <AreaPanel key={area.id} area={area} directory={directory} onSaved={showArea} onArchived={refresh} onClose={() => setSettingsOpen(false)} />
      )}
      {selectedTask && (
        <TaskPanel
          task={selectedTask}
          tasks={allTasks}
          directory={directory}
          onMove={moveTask}
          onUpdate={(taskId, fields) => void updateTask(taskId, fields)}
          onClose={() => setSelectedTaskId(null)}
        />
      )}
    </div>
  );
}

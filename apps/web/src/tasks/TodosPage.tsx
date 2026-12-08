import { useState } from "react";
import type { TaskStatus } from "life-dashboard-shared-types";
import { ProjectPanel } from "../projects/ProjectPanel";
import { AddTaskForm } from "./AddTaskForm";
import { filterTitle, matchesFilter, type TaskFilter } from "./filter";
import { KanbanBoard } from "./KanbanBoard";
import { statusChange } from "./ordering";
import { TaskList } from "./TaskList";
import { TaskPanel } from "./TaskPanel";
import type { TasksState } from "./useTasks";

type View = "list" | "kanban";

interface TodosPageProps {
  tasksState: TasksState;
  /** Narrows the views to one Area or project; the form and task panel still see every task. */
  filter: TaskFilter;
  currentUserId: string | null;
}

/** The To-Dos tab: add tasks, switch between List and Kanban, open one for its progress. */
export function TodosPage({ tasksState, filter, currentUserId }: TodosPageProps) {
  const { tasks, allTasks, directory, loading, error, addTask, updateTask, showProject, refresh } = tasksState;
  const [view, setView] = useState<View>("kanban");
  const [adding, setAdding] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The project being viewed, if the page is narrowed to one.
  const project = filter.kind === "project" ? directory.project(filter.id) : undefined;
  // A shared Project's page shows all its tasks, by in-project priority with
  // no one's ladder (COLLABORATION.md); every other view shows the user's own.
  const shownTasks = project?.shared
    ? allTasks.filter((task) => matchesFilter(task, filter, directory)).map((task) => ({ ...task, priorityLevelId: null }))
    : tasks.filter((task) => matchesFilter(task, filter, directory));
  const selectedTask = allTasks.find((task) => task.id === selectedTaskId) ?? null;
  const canAdd = project?.role !== "viewer";
  const projectPanelOpen = settingsOpen && project !== undefined;

  const moveTask = (taskId: string, status: TaskStatus) => void updateTask(taskId, statusChange(status));
  // One side panel at a time: opening a task closes the project's settings, and the other way round.
  const selectTask = (taskId: string | null) => {
    setSelectedTaskId(taskId);
    if (taskId) setSettingsOpen(false);
  };
  const viewProps = { tasks: shownTasks, directory, selectedTaskId, onSelect: selectTask };

  return (
    <div className={`todos${selectedTask || projectPanelOpen ? " with-panel" : ""}`}>
      <div className="todos-main">
        <header className="page-header">
          <h1>
            {filterTitle(filter, directory)}
            {project?.shared && <span className="shared-badge">Shared</span>}
          </h1>
          {project && (
            <button
              type="button"
              className="quiet"
              aria-expanded={projectPanelOpen}
              onClick={() => {
                setSettingsOpen((open) => !open);
                setSelectedTaskId(null);
              }}
            >
              Project settings
            </button>
          )}
          <div className="view-switch" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              List
            </button>
            <button type="button" aria-pressed={view === "kanban"} onClick={() => setView("kanban")}>
              Kanban
            </button>
          </div>
        </header>
        {!canAdd ? null : adding ? (
          <AddTaskForm
            directory={directory}
            tasks={allTasks}
            sharedProject={project?.shared ? project : undefined}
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
        {error && <p className="status error">{error}</p>}
        {loading ? (
          <p className="empty">Loading…</p>
        ) : view === "list" ? (
          <TaskList {...viewProps} />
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

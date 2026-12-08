import { useState } from "react";
import type { TaskStatus } from "life-dashboard-shared-types";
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
}

/** The To-Dos tab: add tasks, switch between List and Kanban, open one for its progress. */
export function TodosPage({ tasksState, filter }: TodosPageProps) {
  const { tasks, directory, loading, error, addTask, updateTask } = tasksState;
  const [view, setView] = useState<View>("kanban");
  const [adding, setAdding] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
  const shownTasks = tasks.filter((task) => matchesFilter(task, filter, directory));

  const moveTask = (taskId: string, status: TaskStatus) => void updateTask(taskId, statusChange(status));
  const viewProps = { tasks: shownTasks, directory, selectedTaskId, onSelect: setSelectedTaskId };

  return (
    <div className={`todos${selectedTask ? " with-panel" : ""}`}>
      <div className="todos-main">
        <header className="page-header">
          <h1>{filterTitle(filter, directory)}</h1>
          <div className="view-switch" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              List
            </button>
            <button type="button" aria-pressed={view === "kanban"} onClick={() => setView("kanban")}>
              Kanban
            </button>
          </div>
        </header>
        {adding ? (
          <AddTaskForm
            directory={directory}
            tasks={tasks}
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
      {selectedTask && (
        <TaskPanel
          task={selectedTask}
          tasks={tasks}
          directory={directory}
          onMove={moveTask}
          onUpdate={(taskId, fields) => void updateTask(taskId, fields)}
          onClose={() => setSelectedTaskId(null)}
        />
      )}
    </div>
  );
}

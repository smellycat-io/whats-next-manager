import { useState } from "react";
import type { TaskStatus } from "life-dashboard-shared-types";
import { AddTaskForm } from "./AddTaskForm";
import { KanbanBoard } from "./KanbanBoard";
import { statusChange } from "./ordering";
import { TaskList } from "./TaskList";
import { TaskPanel } from "./TaskPanel";
import { useTasks } from "./useTasks";

type View = "list" | "kanban";

/** The To-Dos tab: add tasks, switch between List and Kanban, open one for its progress. */
export function TodosPage() {
  const { tasks, directory, loading, error, addTask, updateTask } = useTasks();
  const [view, setView] = useState<View>("kanban");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;

  const moveTask = (taskId: string, status: TaskStatus) => void updateTask(taskId, statusChange(status));
  const viewProps = { tasks, directory, selectedTaskId, onSelect: setSelectedTaskId };

  return (
    <div className={`todos${selectedTask ? " with-panel" : ""}`}>
      <div className="todos-main">
        <header className="page-header">
          <h1>To-Dos</h1>
          <div className="view-switch" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              List
            </button>
            <button type="button" aria-pressed={view === "kanban"} onClick={() => setView("kanban")}>
              Kanban
            </button>
          </div>
        </header>
        <AddTaskForm directory={directory} tasks={tasks} onAdd={addTask} />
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

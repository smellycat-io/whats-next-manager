import { useState } from "react";
import { AllowedAreas } from "./AllowedAreas";
import type { DriveSpace } from "life-dashboard-api-client";
import { MY_TASKS, matchesFilter } from "life-dashboard-task-rules";
import { DashboardPage } from "../budget/DashboardPage";
import { DrivePage } from "../drive/DrivePage";
import { ManagerPage } from "../manager/ManagerPage";
import { TaskPanel } from "../tasks/TaskPanel";
import type { TasksState } from "../tasks/useTasks";

export const HOME_HASH = "#home";
const HOME: DriveSpace = { kind: "home", id: "me" };

type View = "dashboard" | "manager" | "documents";

/**
 * The person's own dashboard (HOME.md): their tasks across everything, a
 * private manager that files notes into any of their spaces (and makes
 * Areas and projects), and private Documents.
 */
export function HomePage({ tasksState, currentUserId }: { tasksState: TasksState; currentUserId: string | null }) {
  const { allTasks, directory, updateTask, refresh } = tasksState;
  const [view, setView] = useState<View>("manager");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const mine = allTasks.filter((task) => matchesFilter(task, MY_TASKS, directory));
  const selectedTask = allTasks.find((task) => task.id === selectedTaskId) ?? null;

  return (
    <div className={`todos${selectedTask ? " with-panel" : ""}`}>
      <div className="todos-main">
        <header className="page-header">
          <h1>Home</h1>
          <div className="view-switch" role="group" aria-label="View">
            {(["manager", "dashboard", "documents"] as const).map((each) => (
              <button key={each} type="button" aria-pressed={view === each} onClick={() => setView(each)}>
                {{ manager: "Manager", dashboard: "Dashboard", documents: "Documents" }[each]}
              </button>
            ))}
          </div>
        </header>
        {view === "manager" && (
          <>
            <p className="hint">
              Drop in notes, even personal ones: they stay here, and your manager files what belongs elsewhere into your Areas, projects and Workspaces. It asks
              before making anything new or changing a Workspace, and before changing an Area until you always allow it.
            </p>
            <AllowedAreas />
            <ManagerPage space={HOME} shared={false} canAsk canChooseModel currentUserId={currentUserId} onChanged={() => void refresh()} />
          </>
        )}
        {view === "dashboard" && <DashboardPage tasks={mine} canEdit onOpenTask={setSelectedTaskId} />}
        {view === "documents" && <DrivePage space={HOME} canEdit />}
      </div>
      {selectedTask && (
        <TaskPanel
          task={selectedTask}
          tasks={allTasks}
          directory={directory}
          onMove={(taskId, status) => void updateTask(taskId, { status, completed: status === "Done" })}
          onUpdate={(taskId, fields) => void updateTask(taskId, fields)}
          onClose={() => setSelectedTaskId(null)}
        />
      )}
    </div>
  );
}

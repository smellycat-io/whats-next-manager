import { useState } from "react";
import { AllowedAreas } from "./AllowedAreas";
import type { DriveSpace } from "life-dashboard-api-client";
import { DashboardPage } from "../budget/DashboardPage";
import { DrivePage } from "../drive/DrivePage";
import { ManagerPage } from "../manager/ManagerPage";
import { TaskPanel } from "../tasks/TaskPanel";
import type { TasksState } from "../tasks/useTasks";

export const HOME_HASH = "#home";
const HOME: DriveSpace = { kind: "home", id: "me" };

type View = "dashboard" | "manager" | "documents";

/**
 * The person's own dashboard (HOME.md): everything they can see on one
 * dashboard, a private manager that files notes into any of their spaces
 * (and makes Areas and projects), and private Documents.
 */
export function HomePage({ tasksState, currentUserId }: { tasksState: TasksState; currentUserId: string | null }) {
  const { allTasks, directory, updateTask, refresh } = tasksState;
  const [view, setView] = useState<View>("dashboard");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const selectedTask = allTasks.find((task) => task.id === selectedTaskId) ?? null;

  return (
    <div className={`todos${selectedTask ? " with-panel" : ""}`}>
      <div className="todos-main">
        <header className="page-header">
          <div>
            <p className="hint">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
            <h1>Home</h1>
          </div>
          <div className="view-switch" role="group" aria-label="View">
            {(["dashboard", "manager", "documents"] as const).map((each) => (
              <button key={each} type="button" aria-pressed={view === each} onClick={() => setView(each)}>
                {{ dashboard: "Dashboard", manager: "Manager", documents: "Documents" }[each]}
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
        {view === "dashboard" && (
          <DashboardPage
            of={{ kind: "home" }}
            tasksState={tasksState}
            currentUserId={currentUserId}
            canSeeBudget
            canEditBudget
            onOpenTask={setSelectedTaskId}
            onOpenChats={() => setView("manager")}
          />
        )}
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

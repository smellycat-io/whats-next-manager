import { useState } from "react";
import { AllowedAreas } from "./AllowedAreas";
import type { DriveSpace } from "life-dashboard-api-client";
import { BudgetView } from "../budget/ComingSoon";
import { DashboardPage } from "../budget/DashboardPage";
import { QuestionsPage } from "../dashboard/QuestionsPage";
import { ChatCard } from "../dashboard/ChatCard";
import { ViewSwitch } from "../layout/ViewSwitch";
import { hashFor } from "../tasks/filter";
import { DrivePage } from "../drive/DrivePage";
import { ManagerPage } from "../manager/ManagerPage";
import { TaskPanel } from "../tasks/TaskPanel";
import type { TasksState } from "../tasks/useTasks";
import { Heading } from "../layout/Heading";

export const HOME_HASH = "#home";
const HOME: DriveSpace = { kind: "home", id: "me" };

type View = "dashboard" | "questions" | "chat" | "budget" | "manager" | "documents";

/** Home's views, in the wireframes' order. */
const VIEWS: { view: View; label: string }[] = [
  { view: "dashboard", label: "Dashboard" },
  { view: "questions", label: "Questions" },
  { view: "chat", label: "Chat" },
  { view: "budget", label: "Budget" },
  { view: "manager", label: "Manager" },
  { view: "documents", label: "Documents" },
];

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
        <header className="space-header">
          <p className="breadcrumb">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
          <div className="space-title">
            <Heading level={1}>Home</Heading>
          </div>
          <ViewSwitch views={VIEWS} current={view} onChange={setView} />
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
            onOpenQuestions={() => setView("questions")}
          />
        )}
        {view === "questions" && (
          <QuestionsPage of={{ kind: "home" }} tasksState={tasksState} spaceName="Home" onOpenTracker={(where) => (window.location.hash = hashFor(where))} />
        )}
        {view === "chat" && <ChatCard of={{ kind: "home" }} directory={directory} currentUserId={currentUserId} everything />}
        {view === "budget" && <BudgetView scope={null} tasksState={tasksState} />}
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

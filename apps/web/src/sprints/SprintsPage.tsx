import { useState } from "react";
import type { Task, Workspace } from "life-dashboard-shared-types";
import {
  currentSprint,
  inSprint,
  isLead,
  localToday,
  matchesFilter,
  quarterAt,
  sprintAnchorOf,
  sprintLeads,
  sprintPeriodOn,
  sprintPlan,
  statusChange,
  type TaskDirectory,
  waitingLookup,
  weekdayDate,
} from "life-dashboard-task-rules";
import { useProjectSprints, useSprintGoals } from "life-dashboard-app-hooks";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { TaskCard } from "../tasks/TaskCard";
import type { TasksState } from "../tasks/useTasks";
import { ProjectGoals } from "./ProjectGoals";
import { SprintHeader } from "./SprintHeader";
import { SprintRow } from "./SprintRow";

type Tab = "sprint" | "quarter";
const EVERYONE = "";

interface SprintsPageProps {
  workspace: Workspace;
  tasksState: TasksState;
  selectedTaskId: string | null;
  onOpenTask: (taskId: string) => void;
}

/** The Workspace's tasks: those in its Projects. */
export function workspaceTasks(tasks: Task[], workspace: Workspace, directory: TaskDirectory): Task[] {
  return tasks.filter((task) => matchesFilter(task, { kind: "workspace", id: workspace.id }, directory));
}

/**
 * A Workspace's sprint calendar (SPRINTS.md): This sprint, its days with
 * what's due on each and what can be done any day, and This quarter, its
 * six sprints and planning week with their goals.
 */
export function SprintsPage({ workspace, tasksState, selectedTaskId, onOpenTask }: SprintsPageProps) {
  const { allTasks, directory, updateTask } = tasksState;
  const [tab, setTab] = useState<Tab>("sprint");
  const [lead, setLead] = useState(EVERYONE);
  const today = localToday();
  const anchor = sprintAnchorOf(workspace);
  const { sprint, planning } = currentSprint(anchor, today);
  const quarter = quarterAt(anchor, sprint.quarter.index);
  const { goals, error } = useSprintGoals(api, workspace.id, quarter.start, quarter.end);
  const projects = directory.projectsInWorkspace(workspace.id);
  const projectSprints = useProjectSprints(api, projects.map((project) => project.id), quarter.start, quarter.end);

  const inThisSprint = inSprint(workspaceTasks(allTasks, workspace, directory), sprint);
  const leads = sprintLeads(inThisSprint, directory);
  const shown = lead === EVERYONE ? inThisSprint : inThisSprint.filter((task) => isLead(task, lead));
  const plan = sprintPlan(shown, sprint, directory, today);
  const waitingOn = waitingLookup(allTasks);
  const nowPeriod = sprintPeriodOn(anchor, today);
  const rows = (tasks: Task[]) =>
    tasks.map((task) => (
      <TaskCard
        key={task.id}
        layout="row"
        task={task}
        directory={directory}
        today={today}
        waiting={waitingOn(task)}
        selected={task.id === selectedTaskId}
        onSelect={onOpenTask}
        onPriority={(taskId, importance) => void updateTask(taskId, { importance })}
        onComplete={(taskId) => void updateTask(taskId, statusChange("Done"))}
      />
    ));

  return (
    <section className="sprints" aria-label="Sprints">
      <div className="segmented switcher-tabs" role="tablist" aria-label="Sprint calendar">
        <button type="button" role="tab" aria-selected={tab === "sprint"} onClick={() => setTab("sprint")}>
          This sprint
        </button>
        <button type="button" role="tab" aria-selected={tab === "quarter"} onClick={() => setTab("quarter")}>
          This quarter
        </button>
      </div>
      {(error ?? projectSprints.error) && <p className="status error">{error ?? projectSprints.error}</p>}

      {tab === "sprint" ? (
        <>
          <SprintHeader sprint={sprint} planning={planning} goal={goals.get(sprint.start) ?? null}>
            <ProjectGoals projects={projects} sprints={projectSprints.sprints} startDate={sprint.start} />
          </SprintHeader>
          <label className="sprint-person">
            Lead{" "}
            <select value={lead} onChange={(event) => setLead(event.target.value)}>
              <option value={EVERYONE}>Everyone</option>
              {leads.map((person) => (
                <option key={person.userId} value={person.userId}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <div className="task-list sprint-days">
            {plan.overdue.length > 0 && (
              <section className="task-group sprint-day overdue" aria-label="Overdue">
                <Heading level={2}>
                  Overdue <span className="count">{plan.overdue.length}</span>
                </Heading>
                {rows(plan.overdue)}
              </section>
            )}
            {plan.days.map((day) => (
              <section key={day.date} className={`task-group sprint-day${day.date === today ? " today" : ""}${day.tasks.length === 0 ? " empty-day" : ""}`} aria-label={weekdayDate(day.date)}>
                <Heading level={2}>
                  <span>
                    {weekdayDate(day.date)}
                    {day.date === today && <span className="badge">Today</span>}
                  </span>
                  <span className="count">{day.tasks.length}</span>
                </Heading>
                {rows(day.tasks)}
              </section>
            ))}
            <section className="task-group sprint-day" aria-label="Any day this sprint">
              <Heading level={2}>
                Any day this sprint <span className="count">{plan.anyDay.length}</span>
              </Heading>
              {plan.anyDay.length === 0 ? <p className="hint">Nothing in To Do or In Progress without a date.</p> : rows(plan.anyDay)}
            </section>
          </div>
        </>
      ) : (
        <>
          <Heading level={2}>
            {quarter.label}: {weekdayDate(quarter.start)} to {weekdayDate(quarter.end)}
          </Heading>
          <ol className="sprint-rows">
            {[...quarter.sprints, quarter.planning].map((period) => (
              <SprintRow
                key={period.start}
                period={period}
                goal={period.kind === "sprint" ? (goals.get(period.start) ?? null) : null}
                current={period.start === nowPeriod.start}
              >
                {period.kind === "sprint" && <ProjectGoals projects={projects} sprints={projectSprints.sprints} startDate={period.start} />}
              </SprintRow>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

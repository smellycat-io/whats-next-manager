import type { Task, Workspace } from "life-dashboard-shared-types";
import { currentSprint, inSprint, localToday, sprintAnchorOf } from "life-dashboard-task-rules";
import { useSprintGoals } from "life-dashboard-app-hooks";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { SprintHeader } from "../sprints/SprintHeader";

interface CurrentSprintCardProps {
  workspace: Workspace;
  /** The Workspace's tasks. */
  tasks: Task[];
  onOpenSprints: () => void;
}

/** A Workspace dashboard's current sprint (SPRINTS.md): its dates, goal and how many tasks are in it, opening the sprint calendar. */
export function CurrentSprintCard({ workspace, tasks, onOpenSprints }: CurrentSprintCardProps) {
  const { sprint, planning } = currentSprint(sprintAnchorOf(workspace), localToday());
  const { goals } = useSprintGoals(api, workspace.id, sprint.start, sprint.start);
  const count = inSprint(tasks, sprint).length;
  return (
    <section className="dash-card current-sprint" aria-labelledby="current-sprint-title">
      <header className="dash-card-header">
        <Heading level={2} id="current-sprint-title">
          This sprint
        </Heading>
        <button type="button" className="link-button" onClick={onOpenSprints}>
          Open sprint calendar
        </button>
      </header>
      <SprintHeader sprint={sprint} planning={planning} goal={goals.get(sprint.start) ?? null}>
        <p className="sprint-count">
          {count} {count === 1 ? "task" : "tasks"} in it
        </p>
      </SprintHeader>
    </section>
  );
}

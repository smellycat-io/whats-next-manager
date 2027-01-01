import type { Task, Workspace } from "life-dashboard-shared-types";
import { currentSprint, inSprint, localToday, sprintAnchorOf } from "life-dashboard-task-rules";
import { useProjectSprints, useSprintGoals } from "life-dashboard-app-hooks";
import { api } from "../api";
import { Heading } from "../layout/Heading";
import { ProjectGoals } from "../sprints/ProjectGoals";
import { SprintHeader } from "../sprints/SprintHeader";

interface CurrentSprintCardProps {
  workspace: Workspace;
  /** Its Projects, by name, each with its own goal. */
  projects: { id: string; name: string }[];
  /** The Workspace's tasks. */
  tasks: Task[];
  onOpenSprints: () => void;
}

/** A Workspace dashboard's current sprint (SPRINTS.md): its dates, each Project's goal and how many tasks are in it, opening the sprint calendar. */
export function CurrentSprintCard({ workspace, projects, tasks, onOpenSprints }: CurrentSprintCardProps) {
  const { sprint, planning } = currentSprint(sprintAnchorOf(workspace), localToday());
  const { goals } = useSprintGoals(api, workspace.id, sprint.start, sprint.start);
  const projectSprints = useProjectSprints(api, projects.map((project) => project.id), sprint.start, sprint.start);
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
        <ProjectGoals projects={projects} sprints={projectSprints.sprints} startDate={sprint.start} />
        <p className="sprint-count">
          {count} {count === 1 ? "task" : "tasks"} in it
        </p>
      </SprintHeader>
    </section>
  );
}

import { NO_SPRINT_GOAL } from "life-dashboard-task-rules";
import { type ProjectSprints, projectGoal } from "life-dashboard-app-hooks";

interface ProjectGoalsProps {
  /** The Workspace's Projects, by name. */
  projects: { id: string; name: string }[];
  sprints: ProjectSprints["sprints"];
  startDate: string;
}

/** Each Project's goal for one sprint, or "Not picked yet" (LIST.md, Who plans what); set on the Project's List. */
export function ProjectGoals({ projects, sprints, startDate }: ProjectGoalsProps) {
  if (projects.length === 0) return null;
  return (
    <ul className="project-goals" aria-label="Project goals">
      {projects.map((project) => {
        const goal = projectGoal(sprints, project.id, startDate);
        return (
          <li key={project.id}>
            <span className="project-goal-name">{project.name}</span> {goal ?? <span className="sprint-goal-none">{NO_SPRINT_GOAL}</span>}
          </li>
        );
      })}
    </ul>
  );
}

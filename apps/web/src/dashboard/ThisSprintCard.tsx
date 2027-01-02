import type { ProjectSprint, Task } from "life-dashboard-shared-types";
import { type PlanningWeek, type Sprint, NO_SPRINT_GOAL, localToday, noSprintLine, openQuestionsLabel, plannedByLine, sprintCounts, sprintDatesLine, sprintTally } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";
import { SprintInfo } from "../sprints/SprintInfo";

export interface SprintProjectRow {
  id: string;
  name: string;
  tasks: Task[];
  sprint: ProjectSprint | undefined;
}

interface ThisSprintCardProps {
  sprint: Sprint;
  planning: PlanningWeek | null;
  /** The Workspace's Projects, or the Project alone. */
  projects: SprintProjectRow[];
  nameOf: (userId: string) => string;
  /** A Workspace's: each row opens its Project, and the header links to the sprint calendar. */
  workspace?: { onOpenProject: (projectId: string) => void; onOpenSprints: () => void };
  /** A Project's: who planned it, Plan this sprint for someone who can edit tasks, and the List. */
  project?: { onPlan?: () => void; onOpenList: () => void };
}

/**
 * This sprint on a Workspace or Project dashboard (BUDGETS.md, Sprint
 * dashboards): the Workspace's fixed sprint, and for each Project its goal,
 * open and done as its List counts them, its open questions, and whether
 * it's planned. In a planning week it says when the next sprint starts.
 */
export function ThisSprintCard({ sprint, planning, projects, nameOf, workspace, project }: ThisSprintCardProps) {
  const alone = project ? projects[0] : undefined;
  return (
    <section className="dash-card this-sprint" aria-labelledby="this-sprint-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="this-sprint-title">
            This sprint <SprintInfo sprint={sprint} /> {alone && <PlannedTag planned={Boolean(alone.sprint?.planned)} />}
          </Heading>
          <p className="dash-card-sub">{planning ? noSprintLine(sprint) : sprintDatesLine(sprint, localToday())}</p>
        </div>
        {workspace && (
          <button type="button" className="link-button" onClick={workspace.onOpenSprints}>
            Sprint calendar
          </button>
        )}
        {project && (
          <button type="button" className="link-button" onClick={project.onOpenList}>
            Open the List
          </button>
        )}
      </header>
      {alone && project ? (
        <>
          <SprintNumbers row={alone} sprint={sprint} />
          <p className="hint">{plannedByLine(alone.sprint, nameOf) ?? `${alone.name} hasn't planned this sprint yet.`}</p>
          {project.onPlan && !alone.sprint?.planned && (
            <div className="plan-sprint-row">
              <button type="button" className="primary" onClick={project.onPlan}>
                Plan this sprint
              </button>
              <span className="hint">Anyone on {alone.name} who can edit tasks can plan it.</span>
            </div>
          )}
        </>
      ) : (
        <ul className="sprint-projects">
          {projects.map((row) => (
            <li key={row.id}>
              <button type="button" className="sprint-project" onClick={() => workspace?.onOpenProject(row.id)}>
                <span className="sprint-project-name">
                  <strong>{row.name}</strong> <PlannedTag planned={Boolean(row.sprint?.planned)} />
                </span>
                <SprintNumbers row={row} sprint={sprint} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Open questions are tasks waiting for a team to confirm them for the sprint. They aren't counted as open.</p>
    </section>
  );
}

function PlannedTag({ planned }: { planned: boolean }) {
  return <span className={`badge${planned ? " planned" : ""}`}>{planned ? "Planned" : "Not planned yet"}</span>;
}

/** A Project's goal, open and done, and open questions for the sprint. */
function SprintNumbers({ row, sprint }: { row: SprintProjectRow; sprint: Sprint }) {
  const tally = sprintTally(row.tasks, sprint);
  const questions = openQuestionsLabel(tally.questions);
  return (
    <span className="sprint-numbers">
      <span className="sprint-goal-line">
        Sprint goal: {row.sprint?.goal ?? <span className="sprint-goal-none">{NO_SPRINT_GOAL}</span>}
      </span>
      <span className="hint">
        {sprintCounts(tally.open, tally.done)}
        {questions && (
          <>
            {" "}
            <span className="badge questions">{questions}</span>
          </>
        )}
      </span>
    </span>
  );
}

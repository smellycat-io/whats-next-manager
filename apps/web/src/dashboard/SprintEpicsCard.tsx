import { useState } from "react";
import { NO_PROJECT, type SprintEpic, type SprintEpics, type TaskDirectory, otherEpicsLine, sprintEpicDetail, WORDS, capitalized } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";
import { EpicRow } from "../epics/EpicRow";

interface SprintEpicsCardProps {
  epics: SprintEpics;
  directory: TaskDirectory;
  /** "Sam", or "You" for the person looking. */
  ownerName: (userId: string) => string;
  /** "across PMI" on a Workspace, or the Project's name. */
  where: { workspace: string } | { project: string };
  onOpenTask: (taskId: string) => void;
  /** A Project's See all epics: its List's Epics side. A Workspace's opens the card to every open epic. */
  onSeeAll?: () => void;
}

/**
 * Epics in this sprint (BUDGETS.md, Sprint dashboards): the epics with
 * tasks in the sprint, each once, by group; those closed during it under a
 * fold; then how many other open epics have nothing in it. Closing an epic
 * stays on its page.
 */
export function SprintEpicsCard({ epics, directory, ownerName, where, onOpenTask, onSeeAll }: SprintEpicsCardProps) {
  const [all, setAll] = useState(false);
  const count = epics.groups.reduce((sum, group) => sum + group.epics.length, 0);
  const others = otherEpicsLine(epics.others.length);
  const row = ({ epic, summary, inSprint }: SprintEpic) => (
    <EpicRow
      key={epic.id}
      epic={epic}
      summary={summary}
      onOpenTask={onOpenTask}
      detail={sprintEpicDetail((epic.projectId && directory.project(epic.projectId)?.name) || NO_PROJECT, ownerName(epic.ownerUserId), inSprint)}
    />
  );
  const summaryLine =
    "workspace" in where
      ? `${count} ${count === 1 ? `${WORDS.epic} has` : `${WORDS.epics} have`} tasks in this sprint, across ${where.workspace}`
      : `${count} ${where.project} ${count === 1 ? `${WORDS.epic} has` : `${WORDS.epics} have`} tasks in this sprint`;
  const seeAll = onSeeAll ?? (epics.others.length > 0 ? () => setAll((open) => !open) : undefined);

  return (
    <section className="dash-card epics sprint-epics" aria-labelledby="sprint-epics-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="sprint-epics-title">
            {capitalized(WORDS.epics)} in this sprint
          </Heading>
          <p className="dash-card-sub">{count === 0 ? `No ${WORDS.epic} has tasks in this sprint.` : summaryLine}</p>
        </div>
        {seeAll && (
          <button type="button" className="link-button" aria-expanded={onSeeAll ? undefined : all} onClick={seeAll}>
            {!onSeeAll && all ? "Show fewer" : `See all ${WORDS.epics}`}
          </button>
        )}
      </header>
      {epics.groups.map((group) => (
        <div key={group.key} className="sprint-epic-group">
          <Heading level={3}>{group.label}</Heading>
          <ol className="epic-rows">{group.epics.map(row)}</ol>
        </div>
      ))}
      {epics.closed.length > 0 && (
        <details className="epics-closed">
          <summary>Closed this sprint · {epics.closed.length}</summary>
          <ol className="epic-rows">{epics.closed.map(row)}</ol>
        </details>
      )}
      {others && <p className="hint">{others}</p>}
      {all && !onSeeAll && (
        <div className="sprint-epic-group">
          <Heading level={3}>Nothing in this sprint</Heading>
          <ol className="epic-rows">{epics.others.map(row)}</ol>
        </div>
      )}
    </section>
  );
}

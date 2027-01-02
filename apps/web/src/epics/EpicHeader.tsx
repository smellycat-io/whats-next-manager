import type { ReactNode } from "react";
import type { Epic } from "life-dashboard-shared-types";
import { type EpicSummary, progressLabel, waitingLabel, WORDS, capitalized } from "life-dashboard-task-rules";
import { Heading } from "../layout/Heading";

/** "Next: File the form" and "Waiting on Sam for Legal review", each only when there is one. */
export function EpicNextLines({ summary, onOpenTask }: { summary: EpicSummary; onOpenTask?: (taskId: string) => void }) {
  const named = (task: { id: string; name: string }) =>
    onOpenTask ? (
      <button type="button" className="link-button" onClick={() => onOpenTask(task.id)}>
        {task.name}
      </button>
    ) : (
      task.name
    );
  return (
    <>
      {summary.next && <p className="epic-next">Next: {named(summary.next)}</p>}
      {summary.waiting && <p className="epic-waiting">{waitingLabel(summary.waiting)}</p>}
    </>
  );
}

interface EpicHeaderProps {
  epic: Epic;
  summary: EpicSummary;
  ownerName: string;
  /** Its Project's name, or null for one across the Workspace. */
  projectName: string | null;
  onOpenTask: (taskId: string) => void;
  /** Its actions, such as Close epic. */
  children?: ReactNode;
}

/** An epic's page header (EPICS.md): its name, owner, Project and result, "2 of 6 done" with a bar, and what's next or waiting. */
export function EpicHeader({ epic, summary, ownerName, projectName, onOpenTask, children }: EpicHeaderProps) {
  const done = progressLabel(summary.progress);
  return (
    <header className="epic-header">
      <div className="space-title">
        <Heading level={1}>{epic.name}</Heading>
        <span className="kind-badge">{epic.status === "Closed" ? `Closed ${WORDS.epic}` : capitalized(WORDS.epic)}</span>
      </div>
      <p className="epic-meta">
        Owner: {ownerName} · {projectName ?? "Across the Workspace"}
      </p>
      {epic.description && <p className="epic-result">{epic.description}</p>}
      <div className="meter">
        <span>{done}</span>
        <progress value={summary.progress.done} max={Math.max(summary.progress.total, 1)} aria-label={done} />
      </div>
      <EpicNextLines summary={summary} onOpenTask={onOpenTask} />
      {children}
    </header>
  );
}

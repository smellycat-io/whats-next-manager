import type { HTMLAttributes } from "react";
import type { Epic, Task } from "life-dashboard-shared-types";
import { type EpicSummary, progressLabel } from "life-dashboard-task-rules";
import { epicHash } from "../tasks/filter";
import { EpicNextLines } from "./EpicHeader";

interface EpicRowProps {
  epic: Epic;
  summary: EpicSummary;
  /** From useDragReorder, where the place's epics can be reordered. */
  drag?: HTMLAttributes<HTMLLIElement> & { draggable: boolean };
  /** On a List's Epics side (LIST.md, The Epics side): the owner, and its tasks to open. */
  ownerName?: string;
  tasks?: Task[];
  onOpenTask?: (taskId: string) => void;
}

/**
 * One epic in a list (EPICS.md): its name, opening its page, "2 of 6 done"
 * with a bar, and the next step or what's waiting. On a List's Epics side
 * it also names its owner and opens to show its tasks.
 */
export function EpicRow({ epic, summary, drag, ownerName, tasks, onOpenTask }: EpicRowProps) {
  const done = progressLabel(summary.progress);
  return (
    <li className="epic-row" {...drag}>
      <div className="epic-row-when">
        <a className="epic-row-name" href={epicHash(epic.workspaceId, epic.id)}>
          {epic.name}
        </a>
        <span className="count">{done}</span>
      </div>
      {ownerName !== undefined && <progress className="epic-row-bar" value={summary.progress.done} max={Math.max(summary.progress.total, 1)} aria-label={done} />}
      <EpicNextLines summary={summary} onOpenTask={onOpenTask} />
      {ownerName !== undefined && <span className="hint">Owner: {ownerName}</span>}
      {tasks && onOpenTask && tasks.length > 0 && (
        <details className="epic-row-tasks">
          <summary>Its tasks ({tasks.length})</summary>
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>
                <button type="button" className={`link-button${task.completed ? " done" : ""}`} onClick={() => onOpenTask(task.id)}>
                  {task.name}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

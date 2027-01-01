import { useState } from "react";
import type { Task } from "life-dashboard-shared-types";
import { DONE_SHOWN, waitingLookup } from "life-dashboard-task-rules";
import { TaskGroup, type TaskRowsProps } from "./TaskList";

interface DoneSectionProps extends TaskRowsProps {
  /** "Done this sprint", or "Done in the last 14 days". */
  name: string;
  /** Done tasks, newest first. */
  tasks: Task[];
  /** Given, each row can be reopened; on a sprint's List it goes back in this sprint. */
  onReopen?: (taskId: string) => void;
}

/**
 * What was done lately, at the bottom of the List (LIST.md, Done this
 * sprint; Places with no fixed sprint): newest first, with the Lead and
 * the day on each row, the latest five and then Show all.
 */
export function DoneSection({ name, tasks, onReopen, ...rows }: DoneSectionProps) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, DONE_SHOWN);
  return (
    <TaskGroup
      {...rows}
      className="done-section"
      name={name}
      tasks={shown}
      waitingOn={waitingLookup(tasks)}
      count={<span className="count">{tasks.length}</span>}
      collapse={{ open, onToggle: () => setOpen((now) => !now) }}
      rowExtras={(task) => ({
        actions: onReopen && rows.directory.canEdit(task) && (
          <button type="button" className="link-button" onClick={() => onReopen(task.id)}>
            Reopen
          </button>
        ),
      })}
    >
      {tasks.length === 0 && <p className="hint">Nothing yet.</p>}
      {tasks.length > DONE_SHOWN && (
        <button type="button" className="link-button" onClick={() => setAll((now) => !now)}>
          {all ? "Show the latest five" : `Show all ${tasks.length}`}
        </button>
      )}
    </TaskGroup>
  );
}

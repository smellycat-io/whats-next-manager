import { useEffect, useState } from "react";
import { DEFAULT_ARCHIVE_PERIOD, type ArchivePeriod, type Task } from "life-dashboard-shared-types";
import { ARCHIVE_PERIOD_LABELS, archiveOf, deadlineChip, taskWhere, type TaskDirectory, WORDS } from "life-dashboard-task-rules";
import { useDeskNames } from "life-dashboard-app-hooks";
import { api } from "../api";
import { settingsHash } from "../account/settings-tabs";
import { ConfirmButton } from "../projects/ConfirmButton";
import { Heading } from "../layout/Heading";

interface ArchiveViewProps {
  /** The page's tasks, already narrowed; only done ones are used. */
  tasks: Task[];
  directory: TaskDirectory;
  today: string;
  onSelect: (taskId: string) => void;
  onReopen: (taskId: string) => void;
  /** Deletes it for good, by hand: the only way anything leaves the archive. */
  onDelete: (taskId: string) => void;
  onBack: () => void;
  /** Where Done starts: everything finished before it is here. By default, two weeks ago. */
  doneSince?: string;
}

/**
 * Done tasks finished before the last two weeks (ARCHITECTURE.md, To-Dos
 * view switcher), most recent first, each reopened in one click. Those past
 * the person's own period are listed apart, still restorable. Nothing is
 * deleted on its own: Delete removes one for good, by hand, after asking.
 */
export function ArchiveView({ tasks, directory, today, onSelect, onReopen, onDelete, onBack, doneSince }: ArchiveViewProps) {
  const deskNames = useDeskNames();
  const [keeps, setKeeps] = useState<ArchivePeriod>(DEFAULT_ARCHIVE_PERIOD);
  const [showPast, setShowPast] = useState(false);
  useEffect(() => {
    api.getSettings().then((settings) => setKeeps(settings.archiveKeeps), () => undefined);
  }, []);
  const { kept, past } = archiveOf(
    tasks.filter((task) => task.completed),
    keeps,
    today,
    doneSince,
  );

  const rows = (list: Task[]) => (
    <ul className="archive-list">
      {list.map((task) => (
        <li key={task.id}>
          <button type="button" className="task-main" onClick={() => onSelect(task.id)}>
            <span className="task-name">{task.name}</span>
            <span className="task-where">{taskWhere(task, directory, deskNames)}</span>
          </button>
          <span className="badge due plain">{deadlineChip(task, today).label}</span>
          {directory.canEdit(task) && (
            <span className="archive-actions">
              <button type="button" className="outline-button small" onClick={() => onReopen(task.id)}>
                Reopen
              </button>
              <ConfirmButton confirmLabel={directory.sharedProjectOf(task) ? "Delete for everyone" : "Delete for good"} onConfirm={() => onDelete(task.id)}>
                Delete
              </ConfirmButton>
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="dash-card archive" aria-labelledby="archive-title">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="archive-title">Archive</Heading>
          <p className="dash-card-sub">
            {doneSince ? "Finished before this sprint" : "Finished more than 2 weeks ago"}. Yours keeps them {keeps === "forever" ? "forever" : `for ${ARCHIVE_PERIOD_LABELS[keeps]}`} (<a href={settingsHash("tasks")}>change</a>).
          </p>
        </div>
        <button type="button" className="link-button" onClick={onBack}>
          Back to {WORDS.board}
        </button>
      </header>
      {kept.length === 0 ? <p className="hint">Nothing in the archive yet.</p> : rows(kept)}
      {past.length > 0 && (
        <>
          <button type="button" className="link-button" aria-expanded={showPast} onClick={() => setShowPast((open) => !open)}>
            {past.length} past your {ARCHIVE_PERIOD_LABELS[keeps]}
          </button>
          {showPast && (
            <>
              <p className="hint">Nothing is deleted on its own: anyone on them can still reopen them, or delete them by hand.</p>
              {rows(past)}
            </>
          )}
        </>
      )}
    </section>
  );
}

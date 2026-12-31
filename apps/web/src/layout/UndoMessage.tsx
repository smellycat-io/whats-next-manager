import type { Task } from "life-dashboard-shared-types";

interface UndoMessageProps {
  /** The task just marked done, or null when there's nothing to undo. */
  task: Task | null;
  onUndo: () => void;
}

/**
 * The short message with Undo that shows as soon as a task is marked done,
 * wherever that happened (ARCHITECTURE.md, Done and Undo). The app shell
 * shows the one copy; useTasks decides when it goes.
 */
export function UndoMessage({ task, onUndo }: UndoMessageProps) {
  return (
    <div className="undo-message-region" role="status" aria-live="polite">
      {task && (
        <div className="undo-message">
          <span className="undo-message-text">
            Done: <strong>{task.name}</strong>
          </span>
          <button type="button" className="undo-message-button" onClick={onUndo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

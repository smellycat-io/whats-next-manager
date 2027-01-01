import type { UndoOffer } from "life-dashboard-task-rules";

interface UndoMessageProps {
  /** The change just made that can be taken back, or null when there's nothing to undo. */
  offer: UndoOffer | null;
  onUndo: () => void;
}

/**
 * The short message with Undo that shows as soon as a task is marked done
 * or moved, wherever that happened (ARCHITECTURE.md, Done and Undo). The
 * app shell shows the one copy; useTasks decides when it goes.
 */
export function UndoMessage({ offer, onUndo }: UndoMessageProps) {
  return (
    <div className="undo-message-region" role="status" aria-live="polite">
      {offer && (
        <div className="undo-message">
          <span className="undo-message-text">
            {offer.text}
            {offer.task && (
              <>
                : <strong>{offer.task.name}</strong>
              </>
            )}
          </span>
          <button type="button" className="undo-message-button" onClick={onUndo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

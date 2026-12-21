import type { ManagerAction, ManagerChoice } from "life-dashboard-shared-types";
import { managerActionLabel, waitingCount } from "life-dashboard-task-rules";

interface ManagerActionsProps {
  actions: ManagerAction[];
  /** Whether the person looking asked for these, so they confirm them (AI-MANAGER.md, Confirming changes). */
  decides: boolean;
  /** Who does confirm them, for everyone else. */
  askerName: string;
  /** While the manager is still writing the reply, nothing can be decided. */
  busy?: boolean;
  onDecide: (choice: ManagerChoice, doIt: boolean) => void;
  /** Per-change Undo (a manager chat's); a team chat's report undoes all at once instead. */
  onUndo?: (index: number) => void;
}

/**
 * What the manager did and proposes, in a manager chat's reply or a team
 * chat's report: each waiting change with Do it and Skip for the person
 * who asked, Do all when several wait, and who it's waiting on for
 * everyone else.
 */
export function ManagerActions({ actions, decides, askerName, busy = false, onDecide, onUndo }: ManagerActionsProps) {
  const waiting = waitingCount(actions);
  return (
    <>
      <ul className="chat-proposals">
        {actions.map((action, index) => (
          <li key={index} className={action.status === "undone" || action.status === "declined" ? "undone" : undefined}>
            <span>
              {managerActionLabel(action)}
              {action.whereName && <span className="chat-where"> in {action.whereName}</span>}
            </span>
            {action.status === "undone" ? (
              <span className="chat-done">Undone</span>
            ) : action.status === "declined" ? (
              <span className="chat-done">Skipped</span>
            ) : action.approvable && busy ? (
              <span className="chat-done">Waiting for the manager to finish</span>
            ) : action.approvable ? (
              decides ? (
                <span className="chat-approve">
                  <button type="button" onClick={() => onDecide({ index }, true)}>
                    Do it
                  </button>
                  <button type="button" className="quiet" onClick={() => onDecide({ index }, false)}>
                    Skip
                  </button>
                </span>
              ) : (
                <span className="chat-done">Waiting for {askerName}'s OK</span>
              )
            ) : action.status === "proposed" ? (
              <span className="chat-done">Not added (suggested before the manager made changes itself)</span>
            ) : (
              onUndo &&
              action.undoable && (
                <button type="button" className="quiet" onClick={() => onUndo(index)}>
                  Undo
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {decides && !busy && waiting > 1 && (
        <p className="chat-approve chat-approve-all">
          <button type="button" onClick={() => onDecide({ all: true }, true)}>
            Do all {waiting}
          </button>
          <button type="button" className="quiet" onClick={() => onDecide({ all: true }, false)}>
            Skip all
          </button>
        </p>
      )}
    </>
  );
}

import type { Desk, DeskGap } from "life-dashboard-shared-types";
import { shortDate } from "../dates";
import { Heading } from "../layout/Heading";

interface GapsCardProps {
  desk: Desk;
  spaceName: string;
  /** Whether the person may ask the desk's manager: Check for gaps and Research it. */
  canAsk: boolean;
  /** Whether they may add tasks here: Add a task. */
  canAddTasks: boolean;
  checking: boolean;
  onCheck: () => void;
  onResearch: (gap: DeskGap) => void;
  onAddTask: (gap: DeskGap) => void;
}

/**
 * "Gaps found" (DESKS.md, The desk page): when the desk was last checked,
 * and each gap not yet handled, with Research it or Add a task. A check
 * runs only when someone taps Check for gaps.
 */
export function GapsCard({ desk, spaceName, canAsk, canAddTasks, checking, onCheck, onResearch, onAddTask }: GapsCardProps) {
  const open = desk.gaps.filter((gap) => !gap.handledAt);
  return (
    <section className="dash-card" aria-labelledby="desk-gaps">
      <header className="dash-card-header">
        <div>
          <Heading level={2} id="desk-gaps">
            Gaps found
          </Heading>
          <p className="hint">{desk.gapsCheckedAt ? `Checked ${shortDate(desk.gapsCheckedAt)} against ${spaceName}'s Documents and tasks` : "Not checked yet."}</p>
        </div>
        {canAsk && (
          <button type="button" className="outline-button small" disabled={checking} onClick={onCheck}>
            {checking ? "Checking…" : "Check for gaps"}
          </button>
        )}
      </header>
      {desk.gapsCheckedAt && open.length === 0 && <p className="hint">Nothing open. Check again after the desk's work moves on.</p>}
      {open.length > 0 && (
        <ul className="desk-gaps">
          {open.map((gap) => (
            <li key={gap.id}>
              <span>{gap.text}</span>
              <span className="desk-gap-actions">
                {canAsk && (
                  <button type="button" className="link-button" onClick={() => onResearch(gap)}>
                    Research it
                  </button>
                )}
                {canAddTasks && (
                  <button type="button" className="link-button" onClick={() => onAddTask(gap)}>
                    Add a task
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

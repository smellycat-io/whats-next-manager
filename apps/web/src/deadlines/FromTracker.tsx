import { useState } from "react";
import type { DeadlineInput } from "life-dashboard-shared-types";
import { type DeadlineSpace, trackerOffers, weekdayDate } from "life-dashboard-task-rules";
import { type ShownDeadline } from "life-dashboard-app-hooks";
import { useTrackerRows } from "../budget/useProgramsOf";
import { Heading } from "../layout/Heading";

interface FromTrackerProps {
  /** The Workspace or shared Project whose tracker it reads, and whose deadlines it adds to. */
  space: DeadlineSpace;
  deadlines: ShownDeadline[];
  onAdd: (fields: DeadlineInput) => Promise<boolean>;
}

/**
 * From the tracker (DEADLINES.md): the tracker's Programs rows whose
 * Deadlines cell has a clear date, offered for review. Nothing is made
 * until someone adds a row; an added row isn't offered again.
 */
export function FromTracker({ space, deadlines, onAdd }: FromTrackerProps) {
  const rows = useTrackerRows(space);
  const [reviewing, setReviewing] = useState(false);
  const offers = trackerOffers(rows, deadlines.filter((deadline) => deadline.space.kind === space.kind && deadline.space.id === space.id));
  if (offers.length === 0) return null;
  const count = offers.length === 1 ? "1 Programs row" : `${offers.length} Programs rows`;

  return (
    <aside className="dash-card from-tracker" aria-labelledby="from-tracker-title">
      <Heading level={2} id="from-tracker-title">
        From the tracker
      </Heading>
      <p className="muted-text">
        {count} in {space.name}'s tracker {offers.length === 1 ? "has a date" : "have dates"} in Deadlines.
      </p>
      {reviewing ? (
        <section className="might-fit" aria-label="Tracker rows to add">
          {offers.map((offer) => (
            <div key={offer.rowId} className="might-fit-row">
              <span>
                <strong>{offer.name}</strong> · {weekdayDate(offer.date)}
                {offer.description !== offer.date && <span className="muted-text"> · {offer.description}</span>}
              </span>
              <button
                type="button"
                className="outline-button small"
                aria-label={`Add ${offer.name} as a deadline`}
                onClick={() => void onAdd({ name: offer.name, date: offer.date, description: offer.description, trackerRowId: offer.rowId })}
              >
                Add
              </button>
            </div>
          ))}
          <button type="button" className="link-button" onClick={() => setReviewing(false)}>
            Done
          </button>
        </section>
      ) : (
        <button type="button" className="outline-button" onClick={() => setReviewing(true)}>
          Review and add
        </button>
      )}
    </aside>
  );
}

import { useId, useState } from "react";
import { WORDS } from "life-dashboard-task-rules";

/**
 * The info icon beside a page's main Sprint heading (docs/SPRINTS.md, What a
 * sprint is): pointing at it or tabbing to it shows what a sprint is, with
 * this one's dates; Escape hides it again.
 */
export function SprintInfo({ sprint }: { sprint: { start: string; end: string } }) {
  const id = useId();
  const [hidden, setHidden] = useState(false);
  return (
    <span className={`sprint-info${hidden ? " hidden" : ""}`} onMouseLeave={() => setHidden(false)}>
      <button
        type="button"
        className="info-button"
        aria-label="What is a sprint?"
        aria-describedby={id}
        onBlur={() => setHidden(false)}
        onKeyDown={(event) => event.key === "Escape" && setHidden(true)}
      >
        i
      </button>
      <span role="tooltip" id={id} className="info-tip">
        {WORDS.sprintExplained(sprint)}
      </span>
    </span>
  );
}

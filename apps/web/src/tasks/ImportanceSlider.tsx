import { useEffect, useRef, useState } from "react";
import { IMPORTANCE_MAX, IMPORTANCE_MIN } from "life-dashboard-shared-types";

/** Where a newly set priority starts: the middle of the scale. */
const STARTING_IMPORTANCE = Math.round((IMPORTANCE_MIN + IMPORTANCE_MAX) / 2);

// P1 is the highest priority, but sliding right should mean "more
// important", so the slider's position runs opposite to the importance.
function toSliderPosition(importance: number): number {
  return IMPORTANCE_MIN + IMPORTANCE_MAX - importance;
}

const fromSliderPosition = toSliderPosition;

interface ImportanceSliderProps {
  value: number | null;
  onChange: (importance: number | null) => void;
  label: string;
}

/** A 1–10 priority (P1 highest, at the right end of the slider), or none. */
export function ImportanceSlider({ value, onChange, label }: ImportanceSliderProps) {
  if (value === null) {
    return (
      <button type="button" className="quiet" aria-label={`${label}: none. Set one`} onClick={() => onChange(STARTING_IMPORTANCE)}>
        + Priority
      </button>
    );
  }
  return <SetImportance value={value} onChange={onChange} label={label} />;
}

function SetImportance({ value, onChange, label }: ImportanceSliderProps & { value: number }) {
  // Dragging only moves the draft; the change is reported once, on
  // release, so a saved task isn't written at every step of a drag.
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  useEffect(() => {
    draftRef.current = value;
    setDraft(value);
  }, [value]);

  function move(importance: number) {
    draftRef.current = importance;
    setDraft(importance);
  }

  function commit() {
    if (draftRef.current !== value) onChange(draftRef.current);
  }

  return (
    <span className="importance-slider">
      <input
        type="range"
        min={IMPORTANCE_MIN}
        max={IMPORTANCE_MAX}
        step={1}
        aria-label={label}
        aria-valuetext={`Priority ${draft}`}
        title={label}
        value={toSliderPosition(draft)}
        onChange={(event) => move(fromSliderPosition(Number(event.target.value)))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <output>P{draft}</output>
      <button type="button" className="quiet" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange(null)}>
        ×
      </button>
    </span>
  );
}

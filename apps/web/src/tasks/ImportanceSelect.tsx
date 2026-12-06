import { IMPORTANCE_MAX, IMPORTANCE_MIN } from "life-dashboard-shared-types";

const LEVELS = Array.from({ length: IMPORTANCE_MAX - IMPORTANCE_MIN + 1 }, (_, index) => IMPORTANCE_MIN + index);

interface ImportanceSelectProps {
  value: number | null;
  onChange: (importance: number | null) => void;
  label: string;
}

/** A 1–10 priority, 1 (highest) first, or none. */
export function ImportanceSelect({ value, onChange, label }: ImportanceSelectProps) {
  return (
    <select
      aria-label={label}
      title={label}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
    >
      <option value="">Priority –</option>
      {LEVELS.map((level) => (
        <option key={level} value={level}>
          Priority {level}
        </option>
      ))}
    </select>
  );
}

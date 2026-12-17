import { useEffect, useState } from "react";

interface MoneyFieldProps {
  label: string;
  value: number | null;
  /** Called once the person leaves the box or presses Enter, with null for blank. */
  onCommit: (value: number | null) => void;
  disabled?: boolean;
}

/** A dollar amount, saved when the person is done typing rather than on each key. */
export function MoneyField({ label, value, onCommit, disabled }: MoneyFieldProps) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => setText(value === null ? "" : String(value)), [value]);

  function commit() {
    const trimmed = text.replace(/[$,\s]/g, "");
    const amount = trimmed === "" ? null : Number(trimmed);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      setText(value === null ? "" : String(value));
      return;
    }
    if (amount !== value) onCommit(amount);
  }

  return (
    <span className="money-field">
      $
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </span>
  );
}

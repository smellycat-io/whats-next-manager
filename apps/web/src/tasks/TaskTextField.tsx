import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { changedText } from "./task-text";

interface TaskTextFieldProps {
  label: string;
  value: string | null;
  /** A name: one line, never blank. A description: several lines, blank clears it. */
  multiline?: boolean;
  placeholder?: string;
  onSave: (value: string | null) => void;
}

/**
 * A task's name or description, edited in place: saved when the person
 * leaves the box (or presses Enter in a name), and put back with Escape.
 */
export function TaskTextField({ label, value, multiline = false, placeholder, onSave }: TaskTextFieldProps) {
  const [draft, setDraft] = useState(value ?? "");
  const cancelled = useRef(false);
  useEffect(() => setDraft(value ?? ""), [value]);

  function save() {
    const next = cancelled.current ? undefined : changedText(draft, value, !multiline);
    cancelled.current = false;
    if (next === undefined) setDraft(value ?? "");
    else onSave(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      cancelled.current = true;
      event.currentTarget.blur();
    } else if (event.key === "Enter" && !multiline) {
      event.currentTarget.blur();
    }
  }

  const field = {
    "aria-label": label,
    value: draft,
    placeholder,
    onBlur: save,
    onKeyDown,
  };
  return multiline ? (
    <textarea className="task-text task-description" rows={Math.min(8, Math.max(2, draft.split("\n").length))} onChange={(event) => setDraft(event.target.value)} {...field} />
  ) : (
    <input className="task-text task-name" onChange={(event) => setDraft(event.target.value)} {...field} />
  );
}

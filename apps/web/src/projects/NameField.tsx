import { useEffect, useState } from "react";

interface NameFieldProps {
  name: string;
  /** Saves a changed, non-blank name when the field loses focus or Enter is pressed. */
  onSave: (name: string) => void;
  disabled: boolean;
  /** Says why it can't be changed, when disabled. */
  disabledReason: string;
}

/** A Project's or Workspace's name, renamed in place. */
export function NameField({ name, onSave, disabled, disabledReason }: NameFieldProps) {
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);

  function save() {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== name) onSave(trimmed);
    else setDraft(name);
  }

  return (
    <label className="field">
      Name
      <input
        value={draft}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </label>
  );
}

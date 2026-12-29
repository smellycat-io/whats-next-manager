/** One of a Workspace's Projects or desks, as the pickers list it. */
export interface LimitChoice {
  id: string;
  name: string;
}

/** What a picker limits someone to: a Workspace's Projects (COLLABORATION.md) or its desks (DESKS.md). */
export interface LimitKind {
  plural: string;
  /** What having none of them leaves. */
  none: string;
}

export const PROJECT_LIMIT: LimitKind = { plural: "Projects", none: "No Projects: they'll have the Workspace's chat and documents only." };
export const DESK_LIMIT: LimitKind = { plural: "desks", none: "No desks: every desk is hidden from them, but the tasks on them aren't." };

/**
 * Which of a Workspace's Projects or desks someone gets: all of them, null,
 * including any added later; or only those ticked, and ones added later
 * only once someone adds them here.
 */
export function LimitPicker({ kind, choices, value, onChange, label }: { kind: LimitKind; choices: LimitChoice[]; value: string[] | null; onChange: (value: string[] | null) => void; label: string }) {
  const toggle = (id: string, on: boolean) => onChange(on ? [...(value ?? []), id] : (value ?? []).filter((each) => each !== id));
  return (
    <fieldset className="limit-picker">
      <legend className="hint">{label}</legend>
      <label>
        <input type="radio" checked={value === null} onChange={() => onChange(null)} /> All {kind.plural}, and new ones
      </label>
      <label>
        <input type="radio" checked={value !== null} onChange={() => onChange([])} /> Only these
      </label>
      {value !== null && (
        <div className="limit-picker-list">
          {choices.map((choice) => (
            <label key={choice.id}>
              <input type="checkbox" checked={value.includes(choice.id)} onChange={(event) => toggle(choice.id, event.target.checked)} /> {choice.name}
            </label>
          ))}
          {value.length === 0 && <p className="hint">{kind.none}</p>}
        </div>
      )}
    </fieldset>
  );
}

/** How a person's limit reads in People: "All Projects", "Only MAF, PEN" or "No desks". */
export function limitSummary(kind: LimitKind, choices: LimitChoice[], value: string[] | null | undefined): string {
  if (value == null) return `All ${kind.plural}`;
  const names = choices.filter((choice) => value.includes(choice.id)).map((choice) => choice.name);
  return names.length ? `Only ${names.join(", ")}` : `No ${kind.plural}`;
}

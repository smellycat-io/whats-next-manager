import { Heading } from "../layout/Heading";
import { ConfirmButton } from "./ConfirmButton";

/** One kind a space can become, with the confirm that says what happens. */
export interface KindChoice {
  label: string;
  confirmLabel: string;
  /** What moves, what's archived and who loses access. */
  hint: string;
  onConfirm: () => void;
}

/** A project's or Workspace's "Change its kind" (SPACES.md, Changing a space's kind): each choice waits for a confirm. */
export function ChangeKindSection({ choices, busy }: { choices: KindChoice[]; busy: boolean }) {
  if (!choices.length) return null;
  return (
    <section className="panel-section" aria-label="Change its kind">
      <Heading level={3}>Change its kind</Heading>
      {choices.map((choice) => (
        <div key={choice.label} className="change-kind">
          <ConfirmButton disabled={busy} confirmLabel={choice.confirmLabel} onConfirm={choice.onConfirm}>
            {choice.label}
          </ConfirmButton>
          <p className="hint">{choice.hint}</p>
        </div>
      ))}
    </section>
  );
}

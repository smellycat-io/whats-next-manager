interface SwitcherProps {
  label: string;
  options: { key: string; label: string; count: number }[];
  index: number;
  onChange: (index: number) => void;
}

/** The chips and previous and next arrows that switch a card's lists (sprint, open questions). */
export function Switcher({ label, options, index, onChange }: SwitcherProps) {
  const last = options.length - 1;
  return (
    <div className="switcher">
      <div className="switcher-arrows">
        <span className="hint">
          {index + 1} of {options.length}
        </span>
        <button type="button" className="round" aria-label="Previous list" disabled={index === 0} onClick={() => onChange(index - 1)}>
          ‹
        </button>
        <button type="button" className="round" aria-label="Next list" disabled={index === last} onClick={() => onChange(index + 1)}>
          ›
        </button>
      </div>
      <div className="switcher-chips" role="group" aria-label={label}>
        {options.map((option, at) => (
          <button key={option.key} type="button" className="chip" aria-pressed={at === index} onClick={() => onChange(at)}>
            {option.label} {option.count}
          </button>
        ))}
      </div>
    </div>
  );
}

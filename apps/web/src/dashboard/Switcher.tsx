interface SwitcherProps {
  label: string;
  options: { key: string; label: string; count: number }[];
  index: number;
  onChange: (index: number) => void;
}

/**
 * Switches a card between its lists (sprint, open questions): one
 * segmented control, where exactly one list is chosen, with previous and
 * next arrows beside it. It looks like the spaces menu's Ladder order and
 * Most used switch, not like the answer buttons in the list below.
 */
export function Switcher({ label, options, index, onChange }: SwitcherProps) {
  const last = options.length - 1;
  return (
    <div className="switcher">
      <div className="segmented switcher-tabs" role="tablist" aria-label={label}>
        {options.map((option, at) => (
          <button key={option.key} type="button" role="tab" aria-selected={at === index} onClick={() => onChange(at)}>
            {option.label} <span className="switcher-count">{option.count}</span>
          </button>
        ))}
      </div>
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
    </div>
  );
}

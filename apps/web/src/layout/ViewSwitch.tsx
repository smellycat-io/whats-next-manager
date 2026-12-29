/**
 * A page's views (Dashboard · List · Kanban · …), one chosen: a pill-shaped
 * segmented control under the page's title, scrolling sideways when narrow.
 */
export function ViewSwitch<View extends string>({
  views,
  current,
  onChange,
  label = "Views",
}: {
  views: { view: View; label: string }[];
  current: View;
  onChange: (view: View) => void;
  label?: string;
}) {
  return (
    <nav className="view-switch" aria-label={label}>
      {views.map(({ view, label }) => (
        <button key={view} type="button" aria-pressed={view === current} onClick={() => onChange(view)}>
          {label}
        </button>
      ))}
    </nav>
  );
}

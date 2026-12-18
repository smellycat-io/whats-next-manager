/**
 * A page's views (Dashboard · List · Kanban · …), one chosen: a pill-shaped
 * segmented control under the page's title, scrolling sideways when narrow.
 */
export function ViewSwitch<View extends string>({ views, current, onChange }: { views: { view: View; label: string }[]; current: View; onChange: (view: View) => void }) {
  return (
    <nav className="view-switch" aria-label="Views">
      {views.map(({ view, label }) => (
        <button key={view} type="button" aria-pressed={view === current} onClick={() => onChange(view)}>
          {label}
        </button>
      ))}
    </nav>
  );
}

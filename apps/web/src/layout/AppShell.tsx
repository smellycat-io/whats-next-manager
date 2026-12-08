import type { ReactNode } from "react";
import type { TaskDirectory } from "../tasks/directory";
import { ALL_TASKS, hashFor, isSameFilter, type TaskFilter } from "../tasks/filter";

interface AppShellProps {
  directory: TaskDirectory;
  filter: TaskFilter;
  onSignOut: () => void;
  children: ReactNode;
}

/** Sidebar navigation around the current page: every to-do, or one Area's or project's. */
export function AppShell({ directory, filter, onSignOut, children }: AppShellProps) {
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <span className="brand">What's Next</span>
        <NavItem target={ALL_TASKS} current={filter} label="All to-dos" />
        <NavSection heading="Areas" items={directory.areasByName()} kind="area" current={filter} />
        <NavSection heading="Projects" items={directory.projectsByName()} kind="project" current={filter} />
        <button type="button" className="quiet sign-out" onClick={onSignOut}>
          Sign out
        </button>
      </nav>
      <main className="content">{children}</main>
    </div>
  );
}

interface NavSectionProps {
  heading: string;
  items: { id: string; name: string }[];
  kind: "area" | "project";
  current: TaskFilter;
}

function NavSection({ heading, items, kind, current }: NavSectionProps) {
  return (
    <section className="nav-section" aria-label={heading}>
      <h2>{heading}</h2>
      {items.length === 0 ? (
        <p className="nav-empty">None yet</p>
      ) : (
        items.map((item) => <NavItem key={item.id} target={{ kind, id: item.id }} current={current} label={item.name} />)
      )}
    </section>
  );
}

function NavItem({ target, current, label }: { target: TaskFilter; current: TaskFilter; label: string }) {
  const active = isSameFilter(target, current);
  return (
    <a className={`nav-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined} href={hashFor(target)}>
      {label}
    </a>
  );
}

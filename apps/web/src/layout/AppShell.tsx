import { useState, type ReactNode } from "react";
import type { TaskDirectory } from "../tasks/directory";
import { ALL_TASKS, MY_TASKS, hashFor, isSameFilter, type TaskFilter } from "../tasks/filter";
import { NewAreaForm } from "../tasks/NewAreaForm";
import { NewProjectForm } from "../tasks/NewProjectForm";
import type { TasksState } from "../tasks/useTasks";

interface AppShellProps {
  tasksState: TasksState;
  filter: TaskFilter;
  onSignOut: () => void;
  children: ReactNode;
}

/** Opens the To-Dos page on an Area or project, as its sidebar link would. */
function show(filter: TaskFilter) {
  window.location.hash = hashFor(filter);
}

/** Sidebar navigation around the current page: every to-do, or one Area's or project's, and adding either. */
export function AppShell({ tasksState, filter, onSignOut, children }: AppShellProps) {
  const { directory, createArea, createProject } = tasksState;
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <span className="brand">What's Next</span>
        <NavItem target={ALL_TASKS} current={filter} label="All to-dos" />
        {directory.projectsByName().some((project) => project.shared) && <NavItem target={MY_TASKS} current={filter} label="My tasks" />}
        <NavSection
          heading="Areas"
          items={directory.areasByName()}
          kind="area"
          current={filter}
          newForm={(close) => (
            <NewAreaForm
              directory={directory}
              onCreate={createArea}
              onDone={(area) => {
                close();
                if (area) show({ kind: "area", id: area.id });
              }}
            />
          )}
        />
        <NavSection
          heading="Projects"
          items={directory.projectsByName()}
          kind="project"
          current={filter}
          newForm={(close) => (
            <NewProjectForm
              directory={directory}
              onCreate={createProject}
              onDone={(project) => {
                close();
                if (project) show({ kind: "project", id: project.id });
              }}
            />
          )}
        />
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
  items: { id: string; name: string; shared?: boolean }[];
  kind: "area" | "project";
  current: TaskFilter;
  /** The form for adding one, given a way to close it. */
  newForm: (close: () => void) => ReactNode;
}

function NavSection({ heading, items, kind, current, newForm }: NavSectionProps) {
  const [adding, setAdding] = useState(false);
  const singular = kind === "area" ? "Area" : "project";
  return (
    <section className="nav-section" aria-label={heading}>
      <div className="nav-heading">
        <h2>{heading}</h2>
        <button
          type="button"
          className="quiet nav-add"
          aria-label={`New ${singular}`}
          title={`New ${singular}`}
          aria-expanded={adding}
          onClick={() => setAdding((open) => !open)}
        >
          +
        </button>
      </div>
      {adding && newForm(() => setAdding(false))}
      {items.length === 0 && !adding ? (
        <p className="nav-empty">None yet</p>
      ) : (
        items.map((item) => <NavItem key={item.id} target={{ kind, id: item.id }} current={current} label={item.name} shared={item.shared} />)
      )}
    </section>
  );
}

interface NavItemProps {
  target: TaskFilter;
  current: TaskFilter;
  label: string;
  /** Marks a shared Project. */
  shared?: boolean;
}

function NavItem({ target, current, label, shared = false }: NavItemProps) {
  const active = isSameFilter(target, current);
  return (
    <a className={`nav-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined} href={hashFor(target)}>
      {label}
      {shared && (
        <span className="nav-shared" title="Shared" aria-label="shared">
          ●
        </span>
      )}
    </a>
  );
}

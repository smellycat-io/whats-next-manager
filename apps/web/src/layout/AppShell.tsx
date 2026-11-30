import type { ReactNode } from "react";

interface AppShellProps {
  onSignOut: () => void;
  children: ReactNode;
}

/** Sidebar navigation around the current page. Only To-Dos exists so far. */
export function AppShell({ onSignOut, children }: AppShellProps) {
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <span className="brand">What's Next</span>
        <a className="nav-item active" aria-current="page" href="#todos">
          To-Dos
        </a>
        <button type="button" className="quiet sign-out" onClick={onSignOut}>
          Sign out
        </button>
      </nav>
      <main className="content">{children}</main>
    </div>
  );
}

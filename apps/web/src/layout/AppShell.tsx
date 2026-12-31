import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import type { Project, Workspace } from "life-dashboard-shared-types";
import { ALL_TASKS, MY_TASKS, deskFromHash, epicFromHash, hashFor, isSameFilter, type TaskFilter } from "../tasks/filter";
import { BUDGET_HASH, budgetScopeFromHash } from "../budget/BudgetPage";
import { HOME_HASH } from "../home/HomePage";
import { NewAreaForm } from "../tasks/NewAreaForm";
import { NewProjectForm } from "../tasks/NewProjectForm";
import { NewWorkspaceForm } from "../tasks/NewWorkspaceForm";
import type { TasksState } from "../tasks/useTasks";
import { useSwipeLeft } from "./swipe";
import { ACCOUNT_HASH, settingsTabOf } from "../account/settings-tabs";
import { badgeText, titleWithCount } from "life-dashboard-task-rules";
import { chatHash, chatTargetFromHash } from "../chat/chat-hash";
import { type WorkspaceChats, chatSummary } from "life-dashboard-team-chat";
import { useTeamChats } from "../chat/TeamChatsContext";
import { Heading } from "./Heading";
import { UndoMessage } from "./UndoMessage";

interface AppShellProps {
  tasksState: TasksState;
  filter: TaskFilter;
  onSignOut: () => void;
  /** Each Workspace's team chat, for its Chat link's unread mark. */
  children: ReactNode;
}

/** Opens the To-Dos page on an Area, project or Workspace, as its sidebar link would. */
function show(filter: TaskFilter) {
  window.location.hash = hashFor(filter);
}

/**
 * Sidebar navigation around the current page: every to-do, "My tasks",
 * and each Area, Workspace (with its Projects nested under it) and project
 * of the user's own or shared directly, with a way to add each. On a
 * narrow screen the sidebar is a menu behind a ☰ button (styles.css).
 */
/** The What's Next logo (BRAND.md): the outlined file, never typed text, since its apostrophe is custom. `onBrand`: on the evergreen sidebar, always the light-on-dark file. */
function Logo({ onBrand = false }: { onBrand?: boolean }) {
  if (onBrand)
    return (
      <span className="brand">
        <img src="/brand/logo-on-dark.svg" alt="What's Next" width={150} height={18} />
      </span>
    );
  return (
    <picture className="brand">
      <source srcSet="/brand/logo-on-dark.svg" media="(prefers-color-scheme: dark)" />
      <img src="/brand/logo-on-light.svg" alt="What's Next" width={150} height={18} />
    </picture>
  );
}

/** The browser tab's title, as index.html sets it. */
const APP_TITLE = "What's Next";

export function AppShell({ tasksState, filter, onSignOut, children }: AppShellProps) {
  const teamChats = useTeamChats().chats;
  const unreadBadge = chatSummary(teamChats.values()).badge;

  // The unread count in the tab's title, and on the dock or taskbar icon when installed as an app (CHAT.md, Notifications).
  useEffect(() => {
    document.title = titleWithCount(APP_TITLE, unreadBadge);
    if ("setAppBadge" in navigator) void (unreadBadge > 0 ? navigator.setAppBadge(unreadBadge) : navigator.clearAppBadge()).catch(() => undefined);
  }, [unreadBadge]);
  const { directory, createArea, createProject, createWorkspace } = tasksState;
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const swipe = useSwipeLeft(closeMenu);
  // The shell re-renders as the address changes, with the page in it.
  const hash = window.location.hash;
  const onHome = hash === HOME_HASH;
  const onBudget = budgetScopeFromHash(hash) !== undefined;
  // Only a task list's own address highlights it, or one of its desks' or epics' pages (DESKS.md, EPICS.md): Account, Previews and the like highlight nothing (or their own link).
  const listFilter = hash === "" || hash === hashFor(filter) || deskFromHash(hash) !== null || epicFromHash(hash) !== null ? filter : undefined;

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && closeMenu();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen, closeMenu]);

  // Choosing a page, even the one already showing, gets the menu out of the way.
  function closeOnLink(event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest("a")) closeMenu();
  }
  // What's filed under an Area is listed beneath it, and a Workspace's Projects beneath the Workspace (AREAS.md, Filing).
  const areas = directory.areasByName();
  const workspaces = directory.unfiledWorkspaces();
  const projects = directory.unfiledProjects();
  const projectLink = (project: Project, depth = 0) => (
    <NavItem key={project.id} target={{ kind: "project", id: project.id }} current={listFilter} label={project.name} shared={project.shared} depth={depth} />
  );
  const workspaceGroup = (workspace: Workspace, depth = 0) => (
    <div key={workspace.id} className="nav-group">
      <NavItem target={{ kind: "workspace", id: workspace.id }} current={listFilter} label={workspace.name} depth={depth} />
      <ChatLink workspaceId={workspace.id} chats={teamChats.get(workspace.id)} hash={hash} depth={depth + 1} />
      {directory.projectsListedInWorkspace(workspace.id).map((project) => projectLink(project, depth + 1))}
    </div>
  );

  return (
    <div className={`shell${menuOpen ? " menu-open" : ""}`}>
      <header className="top-bar">
        <button
          type="button"
          className="quiet menu-button"
          aria-label="Menu"
          aria-controls="main-nav"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          ☰
        </button>
        <Logo />
      </header>
      {menuOpen && <div className="menu-backdrop" onClick={closeMenu} aria-hidden="true" />}
      <nav id="main-nav" className="sidebar" aria-label="Main" onClick={closeOnLink} {...swipe}>
        <Logo onBrand />
        <a className={`nav-item${onHome ? " active" : ""}`} aria-current={onHome ? "page" : undefined} href={HOME_HASH}>
          Home
        </a>
        <NavItem target={ALL_TASKS} current={listFilter} label="All to-dos" />
        {directory.projectsByName().some((project) => project.shared) && <NavItem target={MY_TASKS} current={listFilter} label="My tasks" />}
        <a className={`nav-item${onBudget ? " active" : ""}`} aria-current={onBudget ? "page" : undefined} href={BUDGET_HASH}>
          Budget
        </a>
        <NavSection
          heading="Areas"
          singular="Area"
          empty={areas.length === 0}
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
        >
          {areas.map((area) => {
            const filed = directory.filedInArea(area.id);
            return (
              <div key={area.id} className="nav-group">
                <NavItem target={{ kind: "area", id: area.id }} current={listFilter} label={area.name} />
                {filed.workspaces.map((workspace) => workspaceGroup(workspace, 1))}
                {filed.projects.map((project) => projectLink(project, 1))}
              </div>
            );
          })}
        </NavSection>
        <NavSection
          heading="Workspaces"
          singular="Workspace"
          // "None yet" only when there are none: filed ones are listed under their Areas.
          empty={directory.workspacesByName().length === 0}
          newForm={(close) => (
            <NewWorkspaceForm
              onCreate={createWorkspace}
              onDone={(workspace) => {
                close();
                if (workspace) show({ kind: "workspace", id: workspace.id });
              }}
            />
          )}
        >
          {workspaces.map((workspace) => workspaceGroup(workspace))}
        </NavSection>
        <NavSection
          heading="Projects"
          singular="project"
          empty={!directory.projectsByName().some((project) => !project.workspaceId)}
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
        >
          {projects.map((project) => projectLink(project))}
        </NavSection>
        <a className="quiet nav-footer-link" href="#connections" aria-current={hash === "#connections" ? "page" : undefined} onClick={closeMenu}>
          Connect Claude
        </a>
        <a className="quiet nav-footer-link" href={ACCOUNT_HASH} aria-current={settingsTabOf(hash) ? "page" : undefined} onClick={closeMenu}>
          Account
        </a>
        <button type="button" className="quiet sign-out" onClick={onSignOut}>
          Sign out
        </button>
      </nav>
      <main className="content">{children}</main>
      <UndoMessage task={tasksState.justDone} onUndo={tasksState.undoJustDone} />
    </div>
  );
}

interface NavSectionProps {
  heading: string;
  /** What its "+" adds, e.g. "Area". */
  singular: string;
  /** Says "None yet" instead of its entries. */
  empty: boolean;
  /** The form for adding one, given a way to close it. */
  newForm: (close: () => void) => ReactNode;
  children: ReactNode;
}

function NavSection({ heading, singular, empty, newForm, children }: NavSectionProps) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="nav-section" aria-label={heading}>
      <div className="nav-heading">
        <Heading level={2}>{heading}</Heading>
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
      {empty && !adding ? <p className="nav-empty">None yet</p> : children}
    </section>
  );
}

interface NavItemProps {
  target: TaskFilter;
  /** The page's filter; none on a page that isn't a task list, like Home. */
  current?: TaskFilter;
  label: string;
  /** Marks a shared Project. */
  shared?: boolean;
  /** How far it's indented: 1 under a Workspace or Area, 2 for a Workspace's Project under an Area. */
  depth?: number;
}

/** The class that indents a sidebar entry `depth` levels. */
const indent = (depth: number) => (depth > 0 ? ` nested depth-${depth}` : "");

/** A Workspace's Chat (CHAT.md): bold while anything's unread, with a count of unread private messages and @mentions. */
function ChatLink({ workspaceId, chats, hash, depth }: { workspaceId: string; chats: WorkspaceChats | undefined; hash: string; depth: number }) {
  const active = chatTargetFromHash(hash)?.workspaceId === workspaceId;
  const { unread, badge } = chatSummary([chats]);
  return (
    <a className={`nav-item${indent(depth)}${active ? " active" : ""}${unread ? " unread" : ""}`} aria-current={active ? "page" : undefined} href={chatHash(workspaceId)}>
      Chat
      {badge > 0 && (
        <span className="nav-badge" aria-label={`${badge} unread`}>
          {badgeText(badge)}
        </span>
      )}
    </a>
  );
}

function NavItem({ target, current, label, shared = false, depth = 0 }: NavItemProps) {
  const active = current !== undefined && isSameFilter(target, current);
  return (
    <a
      className={`nav-item${active ? " active" : ""}${indent(depth)}`}
      aria-current={active ? "page" : undefined}
      href={hashFor(target)}
    >
      {label}
      {shared && (
        <span className="nav-shared" title="Shared" aria-label="shared">
          ●
        </span>
      )}
    </a>
  );
}

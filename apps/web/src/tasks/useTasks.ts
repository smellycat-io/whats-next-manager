import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Area, AreaInput, Project, ProjectInput, Task, TaskInput, Workspace } from "life-dashboard-shared-types";
import { api } from "../api";
import { mergeProjectLoads, projectLoadError, TASKS_REFRESH_SECONDS, TaskDirectory, UNDO_DONE_MS, type UndoOffer, undoOfferFor } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { destinationFields, destinationFor, type Placement } from "./placement";
import { pageIsVisible } from "../page-visible";

/** What the add-task form sends, besides where the task goes. */
export type NewTask = Pick<
  TaskInput,
  "description" | "deadline" | "startDate" | "blockedByTaskIds" | "importance" | "subtasks" | "assignedToUserId" | "deskId" | "epicId"
> & { name: string };

/** Where a new task goes: a personal placement, or a shared Project. */
export type NewTaskDestination = Placement | { sharedProjectId: string };

export interface TasksState {
  /**
   * The user's own view: their personal tasks plus the shared tasks that
   * reach them (COLLABORATION.md), each shared one on their own ladder.
   */
  tasks: Task[];
  /** Every task the user can see: personal ones and every task in their shared Projects. */
  allTasks: Task[];
  directory: TaskDirectory;
  loading: boolean;
  /** The last failed load or save, shown to the user; cleared on the next success. */
  error: string | null;
  addTask: (task: NewTask, destination: NewTaskDestination) => Promise<boolean>;
  updateTask: (id: string, fields: TaskInput) => Promise<void>;
  /** The last change that can be taken back, such as marking a task done, while Undo is offered (ARCHITECTURE.md, Done and Undo). */
  undoOffer: UndoOffer | null;
  /** Takes that change back. */
  undoLast: () => void;
  /** Offers Undo for a change made elsewhere, such as turning a task into an epic. */
  offerUndo: (offer: UndoOffer) => void;
  /** Deletes a task, such as one no one has touched in weeks (BUDGETS.md, Open questions). */
  removeTask: (id: string) => Promise<void>;
  /** Resolve to what was created, or null when saving failed (shown as `error`). */
  createArea: (fields: AreaInput) => Promise<Area | null>;
  createProject: (fields: ProjectInput) => Promise<Project | null>;
  createWorkspace: (name: string) => Promise<Workspace | null>;
  /** Shows a project's saved changes (its name, Areas or settings). */
  showProject: (project: Project) => void;
  /** Shows a Workspace's saved changes (its name). */
  showWorkspace: (workspace: Workspace) => void;
  /** Shows a saved change to an Area. */
  showArea: (area: Area) => void;
  /** Reloads everything, after a change that moves tasks or projects (sharing, leaving, joining). */
  refresh: () => Promise<void>;
}

/** Tasks plus the Areas, projects and priority levels needed to show them, kept fresh. */
export function useTasks(): TasksState {
  const [personalTasks, setPersonalTasks] = useState<Task[]>([]);
  const [sharedTasks, setSharedTasks] = useState<Task[]>([]);
  const [reachingIds, setReachingIds] = useState<ReadonlySet<string>>(new Set());
  const [directory, setDirectory] = useState(TaskDirectory.empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undoOffer, setUndoOffer] = useState<UndoOffer | null>(null);
  // The shared Projects whose tasks to load, kept for the timed refresh.
  const sharedProjectIds = useRef<string[]>([]);
  // Their tasks as last loaded, which a Project whose load fails keeps showing.
  const loadedProjectTasks = useRef<Task[]>([]);

  const loadTasks = useCallback(async () => {
    try {
      const ids = sharedProjectIds.current;
      const [personal, mine, perProject] = await Promise.all([
        api.listTasks(),
        api.listMyTasks(),
        Promise.allSettled(ids.map((id) => api.listProjectTasks(id))),
      ]);
      const projects = mergeProjectLoads(ids, perProject, loadedProjectTasks.current);
      loadedProjectTasks.current = projects.tasks;
      // A shared task's ladder level is the user's own, which only "My tasks" carries.
      const levels = new Map(mine.map((task) => [task.id, task.priorityLevelId]));
      setPersonalTasks(personal);
      setSharedTasks(projects.tasks.map((task) => ({ ...task, priorityLevelId: levels.get(task.id) ?? null })));
      setReachingIds(new Set(levels.keys()));
      setError(projectLoadError(projects.failed));
    } catch (loadError) {
      setError(`Couldn't load tasks: ${messageOf(loadError)}`);
    }
  }, []);

  // Joins anything the user's email was invited to, once a session, before the lists load.
  const claimed = useRef<Promise<unknown> | null>(null);

  const refresh = useCallback(async () => {
    claimed.current ??= api.claimEmailInvites().catch(() => []);
    await claimed.current;
    try {
      const [areas, projects, levels, workspaces] = await Promise.all([
        api.listAreas(),
        api.listProjects(),
        api.listPriorityLevels(),
        api.listWorkspaces(),
      ]);
      const shared = projects.filter((project) => project.shared).map((project) => project.id);
      const members = await Promise.all(shared.map((id) => api.listMembers({ kind: "project", id }, { withInvited: true })));
      sharedProjectIds.current = shared;
      const membersByProject = new Map(shared.map((id, index) => [id, members[index]]));
      setDirectory(new TaskDirectory({ areas, projects, levels, members: membersByProject, workspaces }));
    } catch (loadError) {
      setError(`Couldn't load Areas and projects: ${messageOf(loadError)}`);
    }
    await loadTasks();
    setLoading(false);
  }, [loadTasks]);

  // Re-read on a timer while the tab is in view, and as soon as it comes back into view, so others' changes show without a reload.
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => pageIsVisible() && void loadTasks(), TASKS_REFRESH_SECONDS * 1000);
    const onShown = () => pageIsVisible() && void loadTasks();
    document.addEventListener("visibilitychange", onShown);
    window.addEventListener("focus", onShown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShown);
      window.removeEventListener("focus", onShown);
    };
  }, [refresh, loadTasks]);

  const showProject = useCallback((project: Project) => setDirectory((current) => current.withProject(project)), []);
  const showWorkspace = useCallback((workspace: Workspace) => setDirectory((current) => current.withWorkspace(workspace)), []);
  const showArea = useCallback((area: Area) => setDirectory((current) => current.withArea(area)), []);

  // Saves a new Area or project and adds it to the directory; throws on failure.
  const saveArea = useCallback(async (fields: AreaInput) => {
    const created = await api.createArea(fields);
    setDirectory((current) => current.withArea(created));
    return created;
  }, []);

  const saveProject = useCallback(
    async (fields: ProjectInput) => {
      const created = await api.createProject(fields);
      setDirectory((current) => current.withProject(created));
      // A shared Project also brings its people and its own tasks to load.
      if (created.shared) await refresh();
      return created;
    },
    [refresh],
  );

  /** Creates the placement's new Area and project, if it has them (the Area first, so the project can live in it), and returns where the task goes. */
  const resolveDestination = useCallback(
    async ({ area, project }: Placement): Promise<TaskInput> => {
      let areaId: string | null = null;
      if (area && "newArea" in area) areaId = (await saveArea(area.newArea)).id;
      else if (area) areaId = area.areaId;

      if (project && "newProjectName" in project) {
        const created = await saveProject({ name: project.newProjectName, areaIds: areaId ? [areaId] : [] });
        return destinationFor(areaId, { id: created.id, isNew: true });
      }
      return destinationFor(areaId, project && { id: project.projectId, isNew: false });
    },
    [saveArea, saveProject],
  );

  const createArea = useCallback(
    async (fields: AreaInput) => {
      try {
        const created = await saveArea(fields);
        setError(null);
        return created;
      } catch (saveError) {
        setError(`Couldn't add the Area "${fields.name}": ${messageOf(saveError)}`);
        return null;
      }
    },
    [saveArea],
  );

  const createProject = useCallback(
    async (fields: ProjectInput) => {
      try {
        const created = await saveProject(fields);
        setError(null);
        return created;
      } catch (saveError) {
        setError(`Couldn't add the project "${fields.name}": ${messageOf(saveError)}`);
        return null;
      }
    },
    [saveProject],
  );

  const createWorkspace = useCallback(async (name: string) => {
    try {
      const created = await api.createWorkspace(name);
      setDirectory((current) => current.withWorkspace(created));
      setError(null);
      return created;
    } catch (saveError) {
      setError(`Couldn't add the Workspace "${name}": ${messageOf(saveError)}`);
      return null;
    }
  }, []);

  const addTask = useCallback(
    async (task: NewTask, destination: NewTaskDestination) => {
      try {
        if ("sharedProjectId" in destination) {
          await api.createTask({ ...task, source: "web" }, destination.sharedProjectId);
          // Reloaded, since whether it reaches the user is the API's to say.
          await loadTasks();
        } else {
          const fields = destinationFields(await resolveDestination(destination), task.name);
          const created = await api.createTask({ ...task, source: "web", ...fields });
          setPersonalTasks((current) => [...current, created]);
        }
        setError(null);
        return true;
      } catch (saveError) {
        setError(`Couldn't add "${task.name}": ${messageOf(saveError)}`);
        return false;
      }
    },
    [resolveDestination, loadTasks],
  );

  // Saves a change; with `offersUndo`, one that can be taken back is offered (an Undo itself isn't).
  const saveTask = useCallback(
    async (id: string, fields: TaskInput, offersUndo: boolean) => {
      const patch = (task: Task) => (task.id === id ? { ...task, ...fields } : task);
      const shared = sharedTasks.find((task) => task.id === id);
      // Marked done or moved from anywhere, it's offered back with Undo.
      const before = shared ?? personalTasks.find((task) => task.id === id);
      const offer = offersUndo && before && undoOfferFor(before, fields);
      if (offer) setUndoOffer(offer);
      // Shown right away; a failed save puts the server's copy back.
      setPersonalTasks((current) => current.map(patch));
      setSharedTasks((current) => current.map(patch));
      try {
        if (shared?.projectId) {
          const saved = await api.updateTask(id, fields, shared.projectId);
          // A status change can move the task, and in a planned sprint give it a Lead: Undo puts those back.
          const moved = offersUndo && !offer && undoOfferFor(shared, fields, saved);
          if (moved) setUndoOffer(moved);
          // An assignment or a new priority can change who the task reaches.
          await loadTasks();
        } else {
          const saved = await api.updateTask(id, fields);
          setPersonalTasks((current) => current.map((task) => (task.id === id ? saved : task)));
        }
        setError(null);
      } catch (saveError) {
        setError(`Couldn't save the change: ${messageOf(saveError)}`);
        await loadTasks();
      }
    },
    [personalTasks, sharedTasks, loadTasks],
  );
  const updateTask = useCallback((id: string, fields: TaskInput) => saveTask(id, fields, true), [saveTask]);

  // The offer lasts a few seconds, or until another change replaces it.
  useEffect(() => {
    if (!undoOffer) return;
    const timer = window.setTimeout(() => setUndoOffer(null), UNDO_DONE_MS);
    return () => window.clearTimeout(timer);
  }, [undoOffer]);

  const undoLast = useCallback(() => {
    if (!undoOffer) return;
    setUndoOffer(null);
    const { undo } = undoOffer;
    if (typeof undo === "function") void undo().then(loadTasks);
    else if (undoOffer.task) void saveTask(undoOffer.task.id, undo, false);
  }, [undoOffer, saveTask, loadTasks]);

  const removeTask = useCallback(
    async (id: string) => {
      const shared = sharedTasks.find((task) => task.id === id);
      try {
        await api.deleteTask(id, shared?.projectId ?? undefined);
        setPersonalTasks((current) => current.filter((task) => task.id !== id));
        setSharedTasks((current) => current.filter((task) => task.id !== id));
        setError(null);
      } catch (deleteError) {
        setError(`Couldn't remove the task: ${messageOf(deleteError)}`);
      }
    },
    [sharedTasks],
  );

  const tasks = useMemo(
    () => [...personalTasks, ...sharedTasks.filter((task) => reachingIds.has(task.id))],
    [personalTasks, sharedTasks, reachingIds],
  );
  const allTasks = useMemo(() => [...personalTasks, ...sharedTasks], [personalTasks, sharedTasks]);

  return {
    tasks,
    allTasks,
    directory,
    loading,
    error,
    addTask,
    updateTask,
    undoOffer,
    offerUndo: setUndoOffer,
    undoLast,
    removeTask,
    createArea,
    createProject,
    createWorkspace,
    showProject,
    showWorkspace,
    showArea,
    refresh,
  };
}

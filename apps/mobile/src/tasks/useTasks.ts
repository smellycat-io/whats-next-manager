import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { mergeProjectLoads, projectLoadError, TASKS_REFRESH_SECONDS, TaskDirectory, UNDO_DONE_MS, type UndoOffer, undoOfferFor } from "life-dashboard-task-rules";
import { messageOf } from "life-dashboard-api-client";
import { useServices } from "../services";

export interface TasksState {
  /** The user's personal tasks plus the shared tasks that reach them, each on their own ladder. */
  tasks: Task[];
  /** Every task the user can see: their personal ones and every task in their shared Projects, for the dashboards. */
  allTasks: Task[];
  directory: TaskDirectory;
  loading: boolean;
  /** The last failed load or save, shown to the user; cleared on the next success. */
  error: string | null;
  /** Adds a task to Unsorted, for the dispatcher to file; resolves to whether it saved. */
  addTask: (name: string) => Promise<boolean>;
  updateTask: (task: Task, fields: TaskInput) => Promise<void>;
  /** The last change that can be taken back, such as marking a task done, while Undo is offered (ARCHITECTURE.md, Done and Undo). */
  undoOffer: UndoOffer | null;
  /** Takes that change back. */
  undoLast: () => void;
  /** Offers Undo for a change made elsewhere, such as turning a task into an epic. */
  offerUndo: (offer: UndoOffer) => void;
  /** Deletes a task for good. */
  removeTask: (task: Task) => Promise<void>;
  /** Reloads Areas, projects and tasks. */
  refresh: () => Promise<void>;
}

/** The to-dos and the Areas, projects and ladder levels needed to show them, kept fresh. */
export function useTasks(): TasksState {
  const { api } = useServices();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [otherShared, setOtherShared] = useState<Task[]>([]);
  // The shared Projects whose tasks to load, kept for the timed refresh.
  const sharedProjectIds = useRef<string[]>([]);
  // Their tasks as last loaded, which a Project whose load fails keeps showing.
  const loadedProjectTasks = useRef<Task[]>([]);
  const [directory, setDirectory] = useState(TaskDirectory.empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undoOffer, setUndoOffer] = useState<UndoOffer | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      const ids = sharedProjectIds.current;
      const [personal, shared, perProject] = await Promise.all([
        api.listTasks(),
        api.listMyTasks(),
        Promise.allSettled(ids.map((id) => api.listProjectTasks(id))),
      ]);
      const projects = mergeProjectLoads(ids, perProject, loadedProjectTasks.current);
      loadedProjectTasks.current = projects.tasks;
      setTasks([...personal, ...shared]);
      // The rest of the shared Projects' tasks, which reach the dashboards but not the to-dos.
      const reaching = new Set(shared.map((task) => task.id));
      // Their ladder level is each person's own, and these have none for this user.
      setOtherShared(projects.tasks.filter((task) => !reaching.has(task.id)).map((task) => ({ ...task, priorityLevelId: null })));
      setError(projectLoadError(projects.failed));
    } catch (loadError) {
      setError(`Couldn't load tasks: ${messageOf(loadError)}`);
    }
  }, [api]);

  // Joins anything the user's email was invited to, once a session, before the lists load.
  const claimed = useRef<Promise<unknown> | null>(null);

  const refresh = useCallback(async () => {
    claimed.current ??= api.claimEmailInvites().catch(() => []);
    await claimed.current;
    try {
      const [areas, projects, levels, workspaces] = await Promise.all([api.listAreas(), api.listProjects(), api.listPriorityLevels(), api.listWorkspaces()]);
      // Each shared Project's people, so an overdue task can be given to one of them.
      const shared = projects.filter((project) => project.shared).map((project) => project.id);
      sharedProjectIds.current = shared;
      const members = await Promise.all(shared.map((id) => api.listMembers({ kind: "project", id }, { withInvited: true })));
      setDirectory(new TaskDirectory({ areas, projects, levels, workspaces, members: new Map(shared.map((id, index) => [id, members[index]])) }));
    } catch (loadError) {
      setError(`Couldn't load Areas and projects: ${messageOf(loadError)}`);
    }
    await loadTasks();
    setLoading(false);
  }, [api, loadTasks]);

  useEffect(() => {
    void refresh();
    // Re-read on a timer, so others' changes show without a reload.
    const timer = setInterval(() => void loadTasks(), TASKS_REFRESH_SECONDS * 1000);
    // Timers stop while the app is in the background, so catch up on return.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void loadTasks();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [refresh, loadTasks]);

  const addTask = useCallback(
    async (name: string) => {
      try {
        const created = await api.createTask({ name, source: "phone" });
        setTasks((current) => [...current, created]);
        setError(null);
        return true;
      } catch (saveError) {
        setError(`Couldn't add "${name}": ${messageOf(saveError)}`);
        return false;
      }
    },
    [api],
  );

  // Saves a change; with `offersUndo`, one that can be taken back is offered (an Undo itself isn't).
  const saveTask = useCallback(
    async (task: Task, fields: TaskInput, offersUndo: boolean) => {
      const sharedProjectId = directory.sharedProjectOf(task)?.id;
      const offer = offersUndo && undoOfferFor(task, fields);
      if (offer) setUndoOffer(offer);
      // Shown right away; a failed save puts the server's copy back.
      setTasks((current) => current.map((each) => (each.id === task.id ? { ...each, ...fields } : each)));
      try {
        const saved = await api.updateTask(task.id, fields, sharedProjectId);
        // A status change can move the task, and in a planned sprint give it a Lead: Undo puts those back.
        const moved = sharedProjectId && offersUndo && !offer && undoOfferFor(task, fields, saved);
        if (moved) setUndoOffer(moved);
        // A shared task's ladder level is the user's own, which only "My
        // tasks" carries, so it's reloaded rather than taken from the save.
        if (sharedProjectId) await loadTasks();
        else setTasks((current) => current.map((each) => (each.id === task.id ? saved : each)));
        setError(null);
      } catch (saveError) {
        setError(`Couldn't save the change: ${messageOf(saveError)}`);
        await loadTasks();
      }
    },
    [api, directory, loadTasks],
  );
  const updateTask = useCallback((task: Task, fields: TaskInput) => saveTask(task, fields, true), [saveTask]);

  // The offer lasts a few seconds, or until another change replaces it.
  useEffect(() => {
    if (!undoOffer) return;
    const timer = setTimeout(() => setUndoOffer(null), UNDO_DONE_MS);
    return () => clearTimeout(timer);
  }, [undoOffer]);

  const undoLast = useCallback(() => {
    if (!undoOffer) return;
    setUndoOffer(null);
    const { undo } = undoOffer;
    if (typeof undo === "function") void undo().then(refresh);
    else if (undoOffer.task) void saveTask(undoOffer.task, undo, false);
  }, [undoOffer, saveTask, refresh]);

  const removeTask = useCallback(
    async (task: Task) => {
      setTasks((current) => current.filter((each) => each.id !== task.id));
      setOtherShared((current) => current.filter((each) => each.id !== task.id));
      try {
        await api.deleteTask(task.id, directory.sharedProjectOf(task)?.id);
        setError(null);
      } catch (deleteError) {
        setError(`Couldn't remove "${task.name}": ${messageOf(deleteError)}`);
        await loadTasks();
      }
    },
    [api, directory, loadTasks],
  );

  const allTasks = useMemo(() => [...tasks, ...otherShared], [tasks, otherShared]);

  return { tasks, allTasks, directory, loading, error, addTask, updateTask, undoOffer, offerUndo: setUndoOffer, undoLast, removeTask, refresh };
}

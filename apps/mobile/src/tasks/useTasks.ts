import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { localToday, TaskDirectory } from "life-dashboard-task-rules";
import { messageOf } from "../errors";
import { useServices } from "../services";

// The same pace as the web app's board: agents report every few minutes.
const REFRESH_SECONDS = 30;

export interface TasksState {
  /** The user's personal tasks plus the shared tasks that reach them, each on their own ladder. */
  tasks: Task[];
  directory: TaskDirectory;
  loading: boolean;
  /** The last failed load or save, shown to the user; cleared on the next success. */
  error: string | null;
  /** Adds a task to Unsorted, for the dispatcher to file; resolves to whether it saved. */
  addTask: (name: string) => Promise<boolean>;
  updateTask: (task: Task, fields: TaskInput) => Promise<void>;
  /** Reloads Areas, projects and tasks. */
  refresh: () => Promise<void>;
}

/** The to-dos and the Areas, projects and ladder levels needed to show them, kept fresh. */
export function useTasks(): TasksState {
  const { api } = useServices();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [directory, setDirectory] = useState(TaskDirectory.empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      const [personal, shared] = await Promise.all([api.listTasks(), api.listMyTasks(localToday())]);
      setTasks([...personal, ...shared]);
      setError(null);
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
      setDirectory(new TaskDirectory({ areas, projects, levels, workspaces }));
    } catch (loadError) {
      setError(`Couldn't load Areas and projects: ${messageOf(loadError)}`);
    }
    await loadTasks();
    setLoading(false);
  }, [api, loadTasks]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void loadTasks(), REFRESH_SECONDS * 1000);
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

  const updateTask = useCallback(
    async (task: Task, fields: TaskInput) => {
      const sharedProjectId = directory.sharedProjectOf(task)?.id;
      // Shown right away; a failed save puts the server's copy back.
      setTasks((current) => current.map((each) => (each.id === task.id ? { ...each, ...fields } : each)));
      try {
        const saved = await api.updateTask(task.id, fields, sharedProjectId);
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

  return { tasks, directory, loading, error, addTask, updateTask, refresh };
}

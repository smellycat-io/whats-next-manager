import { useCallback, useEffect, useState } from "react";
import type { Task, TaskInput } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { TaskDirectory } from "./directory";
import { destinationFields, type Destination, type Placement } from "./placement";

// Agents report progress every few minutes, so this keeps the board
// current without hammering the API.
const REFRESH_SECONDS = 30;

export interface TasksState {
  tasks: Task[];
  directory: TaskDirectory;
  loading: boolean;
  /** The last failed load or save, shown to the user; cleared on the next success. */
  error: string | null;
  addTask: (name: string, description: string, placement: Placement) => Promise<boolean>;
  updateTask: (id: string, fields: TaskInput) => Promise<void>;
}

/** Tasks plus the Areas, projects and priority levels needed to show them, kept fresh. */
export function useTasks(): TasksState {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [directory, setDirectory] = useState(TaskDirectory.empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      setTasks(await api.listTasks());
      setError(null);
    } catch (loadError) {
      setError(`Couldn't load tasks: ${messageOf(loadError)}`);
    }
  }, []);

  useEffect(() => {
    async function loadAll() {
      try {
        const [areas, projects, levels] = await Promise.all([api.listAreas(), api.listProjects(), api.listPriorityLevels()]);
        setDirectory(new TaskDirectory(areas, projects, levels));
      } catch (loadError) {
        setError(`Couldn't load Areas and projects: ${messageOf(loadError)}`);
      }
      await loadTasks();
      setLoading(false);
    }
    void loadAll();
    const timer = window.setInterval(() => void loadTasks(), REFRESH_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [loadTasks]);

  /** Creates the placement's new Area or project, if it has one, and returns where the task goes. */
  const resolveDestination = useCallback(async (placement: Placement): Promise<Destination> => {
    if (placement.kind === "newArea") {
      const area = await api.createArea({
        name: placement.name,
        kind: placement.areaKind,
        defaultPriorityLevelId: placement.defaultPriorityLevelId,
      });
      setDirectory((current) => current.withArea(area));
      return { areaId: area.id };
    }
    if (placement.kind === "newProject") {
      const project = await api.createProject({ name: placement.name, areaIds: placement.areaId ? [placement.areaId] : [] });
      setDirectory((current) => current.withProject(project));
      return { projectId: project.id };
    }
    return placement.destination;
  }, []);

  const addTask = useCallback(async (name: string, description: string, placement: Placement) => {
    try {
      const destination = await resolveDestination(placement);
      const created = await api.createTask({
        name,
        description: description || undefined,
        source: "web",
        ...destinationFields(destination, name),
      });
      setTasks((current) => [...current, created]);
      setError(null);
      return true;
    } catch (saveError) {
      setError(`Couldn't add "${name}": ${messageOf(saveError)}`);
      return false;
    }
  }, [resolveDestination]);

  const updateTask = useCallback(
    async (id: string, fields: TaskInput) => {
      // Shown right away; a failed save puts the server's copy back.
      setTasks((current) => current.map((task) => (task.id === id ? { ...task, ...fields } : task)));
      try {
        const saved = await api.updateTask(id, fields);
        setTasks((current) => current.map((task) => (task.id === id ? saved : task)));
        setError(null);
      } catch (saveError) {
        setError(`Couldn't save the change: ${messageOf(saveError)}`);
        await loadTasks();
      }
    },
    [loadTasks],
  );

  return { tasks, directory, loading, error, addTask, updateTask };
}

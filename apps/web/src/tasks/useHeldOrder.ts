import { useRef } from "react";
import type { Task } from "life-dashboard-shared-types";
import { heldOrder } from "life-dashboard-task-rules";

/**
 * List and Kanban rows stay put while a task is open, so editing or
 * reprioritizing one, or a refresh, doesn't move the list under you as
 * you go through it task by task (ARCHITECTURE.md, To-Dos view
 * switcher). Closing the task, or changing `scope` (the page, sort, Show
 * or search), sorts again.
 */
export function useHeldOrder(sorted: Task[], holding: boolean, scope: string): Task[] {
  const held = useRef<{ scope: string; ids: string[] } | null>(null);
  if (!holding) held.current = null;
  else if (held.current?.scope !== scope) held.current = { scope, ids: sorted.map((task) => task.id) };
  const shown = heldOrder(sorted, held.current?.ids ?? null);
  if (held.current) held.current.ids = shown.map((task) => task.id);
  return shown;
}

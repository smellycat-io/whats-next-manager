import type { Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";

/** The words of a search, lower-cased; none for a blank one. */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Whether a task matches a search: every word appears somewhere in its
 * name, description, subtasks, or the names of the project and Areas it
 * sits in, in any order and case ("maf deck" finds "Draft the deck" in
 * MAF). A blank search matches everything.
 */
export function matchesSearch(task: Task, query: string, directory: TaskDirectory): boolean {
  const words = searchWords(query);
  if (!words.length) return true;
  const project = task.projectId ? directory.project(task.projectId)?.name : undefined;
  const text = [task.name, task.description ?? "", ...task.subtasks.map((subtask) => subtask.name), project ?? "", ...directory.areaNames(task)].join("\n").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** What a search found: "3 tasks match", or "No tasks match “deck”". */
export function matchSummary(count: number, query: string): string {
  if (count === 0) return `No tasks match “${query.trim()}”`;
  return `${count} task${count === 1 ? "" : "s"} match${count === 1 ? "es" : ""}`;
}

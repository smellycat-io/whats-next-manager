import type { Epic, Task } from "life-dashboard-shared-types";
import type { TaskDirectory } from "./directory";
import { type Blocker, localToday, waitingLookup } from "./availability";

/**
 * Epics (EPICS.md): one result that takes several tasks. Their tasks, and
 * the epics in each place, follow one order everyone shares.
 */

/** Where a list of epics is shown, keying its shared order: a Project's page, a desk's, or the Workspace's (epics with no project). */
export type EpicPlace = { kind: "project"; id: string } | { kind: "desk"; id: string } | { kind: "workspace" };

export function epicPlaceKey(place: EpicPlace): string {
  return place.kind === "workspace" ? "workspace" : `${place.kind}:${place.id}`;
}

/** The epics shown in a place: a Project's, a desk's, or the Workspace's own (those with no project). */
export function epicsIn(epics: Epic[], place: EpicPlace): Epic[] {
  if (place.kind === "project") return epics.filter((epic) => epic.projectId === place.id);
  if (place.kind === "desk") return epics.filter((epic) => epic.deskId === place.id);
  return epics.filter((epic) => epic.projectId === null);
}

/**
 * Items in a shared order: those it places first, in its order, then the
 * rest oldest first. A task moved into an epic isn't placed yet, so it
 * comes last; ids that are gone drop out.
 */
export function inSharedOrder<T extends { id: string; createdAt: string | null }>(items: T[], order: readonly string[] | undefined): T[] {
  const position = new Map((order ?? []).map((id, index) => [id, index]));
  const placed = items.filter((item) => position.has(item.id)).sort((a, b) => position.get(a.id)! - position.get(b.id)!);
  const rest = items.filter((item) => !position.has(item.id)).sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  return [...placed, ...rest];
}

/** An epic's tasks in its order. Subtasks follow their task, so they're never counted on their own. */
export function epicTasks(epic: Epic, tasks: Task[]): Task[] {
  return inSharedOrder(
    tasks.filter((task) => task.epicId === epic.id),
    epic.taskIds,
  );
}

export interface EpicProgress {
  done: number;
  total: number;
}

function epicProgress(tasks: Task[]): EpicProgress {
  return { done: tasks.filter((task) => task.completed).length, total: tasks.length };
}

/** "2 of 6 done", or "No tasks yet" for an epic with none. */
export function progressLabel({ done, total }: EpicProgress): string {
  return total === 0 ? "No tasks yet" : `${done} of ${total} done`;
}

export interface EpicWaiting {
  /** The open task held up; null when it's the epic itself, waiting on what the task it was turned from waited on. */
  task: Task | null;
  /** What it waits on: the first of its blockers not done yet. */
  blocker: Blocker;
  /** That blocker's Lead, when it has one. */
  person: string | null;
}

export interface EpicSummary {
  progress: EpicProgress;
  /** The first task in its order that isn't done and isn't waiting on another. */
  next: Task | null;
  /** The first task in its order held up by one not done yet, and who that's on. */
  waiting: EpicWaiting | null;
  /** Every task is done, so the page suggests closing it. */
  canClose: boolean;
}

/**
 * Where an epic stands, from its tasks in order: progress, the next step,
 * what's waiting and on whom, and whether to suggest closing it. `allTasks`
 * lets a blocker outside the epic count.
 */
export function epicSummary(epic: Epic, ordered: Task[], allTasks: Task[], directory: TaskDirectory, today = localToday()): EpicSummary {
  const waitingOn = waitingLookup(allTasks, today);
  const open = ordered.filter((task) => !task.completed);
  const next = open.find((task) => waitingOn(task).blockers.length === 0) ?? null;
  // The epic's own blockers come first: those of the task it was turned from, until they're done.
  const ownBlocker = allTasks.find((task) => epic.blockedByTaskIds.includes(task.id) && !task.completed);
  const held = ownBlocker ? null : open.find((task) => waitingOn(task).blockers.length > 0);
  const blocker = ownBlocker ?? (held ? waitingOn(held).blockers[0] : undefined);
  const progress = epicProgress(ordered);
  return {
    progress,
    next,
    waiting: blocker ? { task: held ?? null, blocker, person: blocker.assignedToUserId ? directory.assigneeName(blocker as Task) : null } : null,
    canClose: epic.status === "Open" && progress.total > 0 && open.length === 0,
  };
}

/** "Waiting on Sam for Find trustees", or "Waiting on Find trustees" when nobody leads it. */
export function waitingLabel({ blocker, person }: EpicWaiting): string {
  return person ? `Waiting on ${person} for ${blocker.name}` : `Waiting on ${blocker.name}`;
}

/** The epics a task can be put in: its Workspace's open ones, those of its own project or of none. The one it's in stays listed. */
export function epicChoices(epics: Epic[], task: Pick<Task, "projectId" | "epicId">): Epic[] {
  return epics.filter((epic) => epic.id === task.epicId || (epic.status === "Open" && (epic.projectId === null || epic.projectId === task.projectId)));
}

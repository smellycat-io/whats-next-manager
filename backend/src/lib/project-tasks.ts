import { TableItem, deleteItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { conflict } from "../http/errors";
import { taskUpdatesPrefix } from "./tasks";
import { queryTasks } from "./task-items";

// A task an agent is in the middle of can't move or go: its worker would lose it.
const AGENT_WORKING_STATES = new Set(["claimed", "running"]);

/** A personal project's tasks, and every task in the same partition (for what waits on them). */
export async function personalProjectTasks(pk: string, projectId: string): Promise<{ tasks: TableItem[]; allTasks: TableItem[] }> {
  const allTasks = await queryTasks(pk);
  return { tasks: allTasks.filter((task) => task.projectId === projectId), allTasks };
}

/** Refuses while an agent is working on one of the tasks; `then` says what to do once it's done, e.g. "share the project". */
export function assertNoAgentWorking(tasks: TableItem[], then: string): void {
  const busy = tasks.find((task) => AGENT_WORKING_STATES.has(task.agentState as string));
  if (busy) throw conflict(`An agent is working on "${busy.name}"; ${then} once it's done`);
}

/** The tasks' progress logs, from the partition they're in. */
export async function updatesOf(tasks: TableItem[]): Promise<TableItem[]> {
  const logs = await Promise.all(tasks.map((task) => queryByPk(task.pk, taskUpdatesPrefix(sortKeys.task.idOf(task)))));
  return logs.flat();
}

export async function deleteAll(items: TableItem[]): Promise<void> {
  await Promise.all(items.map((item) => deleteItem(item.pk, item.sk)));
}

/** Stops the remaining tasks in `pk` from waiting on tasks that are leaving it (moved or deleted). */
export async function unblockFrom(pk: string, allTasks: TableItem[], leavingIds: ReadonlySet<string>): Promise<void> {
  const now = new Date().toISOString();
  await Promise.all(
    allTasks
      .filter((task) => !leavingIds.has(sortKeys.task.idOf(task)))
      .filter((task) => ((task.blockedByTaskIds as string[] | undefined) ?? []).some((id) => leavingIds.has(id)))
      .map((task) =>
        updateItem(pk, task.sk, {
          blockedByTaskIds: (task.blockedByTaskIds as string[]).filter((id) => !leavingIds.has(id)),
          updatedAt: now,
        }),
      ),
  );
}

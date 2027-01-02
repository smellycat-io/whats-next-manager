import type { Task } from "life-dashboard-shared-types";
import { shortDate } from "./dashboard";
import { dollars } from "./tracker";
import { WORDS } from "./words";

/**
 * Turning a Workspace Project's task into an epic (EPICS.md, From a task),
 * and the rules both apps and the API share for it.
 */

/** The most subtasks one conversion carries: it's written all at once, and one write holds 100 items. */
export const MAX_SUBTASKS_TO_EPIC = 95;

/** The epic's name from the task's: a leading "Epic |" comes off. */
export function epicNameOf(taskName: string): string {
  return taskName.replace(/^\s*epic\s*\|\s*/i, "").trim() || taskName.trim();
}

type Convertible = Pick<Task, "completed" | "epicId" | "agentState" | "subtasks">;

/** Why a task can't become an epic, said plainly, or null when it can. */
export function whyNotAnEpic(task: Convertible): string | null {
  if (task.completed) return `A finished task can't become ${WORDS.anEpic}. Reopen it first.`;
  if (task.epicId) return `This task is already in ${WORDS.anEpic}. Take it out of the ${WORDS.epic} first.`;
  if (task.agentState === "claimed") return "An agent is working on this task. Wait until it's done.";
  if (task.subtasks.length > MAX_SUBTASKS_TO_EPIC) return `This task has more than ${MAX_SUBTASKS_TO_EPIC} subtasks, too many to move at once.`;
  return null;
}

/** Who sees the epic through: the task's Lead, or the person converting it when there's none or the Lead hasn't joined the Workspace. */
export function epicOwnerOf(task: Pick<Task, "assignedToUserId">, workspaceMemberIds: ReadonlySet<string>, actorUserId: string): string {
  const lead = task.assignedToUserId;
  return lead && workspaceMemberIds.has(lead) ? lead : actorUserId;
}

type Kept = Pick<Task, "deadline" | "status" | "importance" | "estimatedCost" | "actualCost" | "costUnknown" | "involvedUserIds">;

/** What an epic can't hold, set on this task: it stays with the original task, and the confirm lists it. */
export function keptWithTask(task: Kept): string[] {
  const involved = task.involvedUserIds.length;
  return [
    task.deadline && `Deadline ${shortDate(task.deadline.slice(0, 10))}`,
    `Status ${task.status}`,
    task.importance !== null && `Priority P${task.importance}`,
    task.estimatedCost !== null && `Estimated cost ${dollars(task.estimatedCost)}`,
    task.actualCost !== null && `Actual cost ${dollars(task.actualCost)}`,
    task.costUnknown && "Cost not known yet",
    involved > 0 && `${involved} ${involved === 1 ? "person" : "people"} Involved`,
  ].filter((line): line is string => Boolean(line));
}

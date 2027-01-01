import type { TaskChange } from "life-dashboard-shared-types";
import { type TableItem, deleteItem, getItem, queryByPk, updateItem } from "../db/client";
import { type StoredAction, shownAction } from "./chats";
import { callerDay } from "../http/local-day";
import { sortKeys } from "../db/keys";
import { badRequest, forbidden, notFound } from "../http/errors";
import { asksManager } from "life-dashboard-task-rules";
import { invokeReplyFunction } from "../manager/reply-function";
import { type Mentionable, mentionsIn } from "./conversations";
import { listProjectPeople } from "./members";
import { addTaskUpdate, taskUpdatesPrefix } from "./tasks";

/**
 * Comments on a task (COLLABORATION.md, Task comments): entries in its progress log of
 * kind "comment", so they go with the task and agents read them too.
 * Anyone who can see the task comments; only its writer edits or deletes
 * one. An @mention, and the assignee, are notified in the background, and
 * @manager asks the manager (manager/task-comment-answers.ts).
 */

/** The longest comment, in characters. */
export const COMMENT_MAX_CHARS = 4000;

/** Where a task is, and who's acting. */
export interface CommentTarget {
  pk: string;
  /** Set for a shared Project's task, whose people can be @mentioned. */
  sharedProjectId?: string;
  actorUserId: string;
}

function textOf(text: unknown): string {
  if (typeof text !== "string" || !text.trim()) throw badRequest("text is required");
  const trimmed = text.trim();
  if (trimmed.length > COMMENT_MAX_CHARS) throw badRequest(`A comment can be at most ${COMMENT_MAX_CHARS} characters`);
  return trimmed;
}

/** Who a task's comments can @mention: a shared Project's people; nobody on a personal task. */
async function mentionable(target: CommentTarget): Promise<Mentionable[]> {
  if (!target.sharedProjectId) return [];
  return (await listProjectPeople(target.sharedProjectId)).map((person) => ({
    userId: person.userId,
    email: (person.email as string | null) ?? null,
    displayName: (person.displayName as string | null) ?? null,
  }));
}

/** Tells the people a comment is for, and asks the manager when it says @manager, where there's a background function to do it. */
async function notifyLater(item: TableItem, managerAnswers = true): Promise<void> {
  if (!process.env.MANAGER_REPLY_FUNCTION_NAME) return;
  await invokeReplyFunction({ kind: "task_comment_notify", pk: item.pk, sk: item.sk }).catch((error) => console.error("Couldn't ask to notify a comment", error));
  if (managerAnswers && asksManager(item.text as string)) {
    await invokeReplyFunction({ kind: "task_comment_answer", pk: item.pk, sk: item.sk }).catch((error) => console.error("Couldn't ask the manager about a comment", error));
  }
}

/** Adds a comment. An epic's (EPICS.md, From a task) doesn't ask the manager, which works on tasks. */
export async function addTaskComment(target: CommentTarget, taskId: string, text: unknown, { asksManager: managerAnswers = true } = {}): Promise<TableItem> {
  const body = textOf(text);
  const mentions = mentionsIn(body, await mentionable(target));
  const item = await addTaskUpdate(target.pk, taskId, { kind: "comment", text: body, actorUserId: target.actorUserId }, { mentions, day: callerDay() });
  await notifyLater(item, managerAnswers);
  return item;
}

/** A comment on this task that the actor wrote; anyone else's is refused. */
async function ownComment(target: CommentTarget, taskId: string, commentId: string): Promise<TableItem> {
  const item = await getItem(target.pk, sortKeys.taskUpdate.for(commentId));
  if (!item || item.taskId !== taskId || item.kind !== "comment") throw notFound("Comment");
  if (item.actorUserId !== target.actorUserId) throw forbidden("Only the person who wrote a comment can change it");
  return item;
}

export async function editTaskComment(target: CommentTarget, taskId: string, commentId: string, text: unknown): Promise<TableItem> {
  const item = await ownComment(target, taskId, commentId);
  const body = textOf(text);
  const updated = await updateItem(item.pk, item.sk, { text: body, mentions: mentionsIn(body, await mentionable(target)), editedAt: new Date().toISOString() });
  if (!updated) throw notFound("Comment");
  return updated;
}

export async function deleteTaskComment(target: CommentTarget, taskId: string, commentId: string): Promise<void> {
  const item = await ownComment(target, taskId, commentId);
  await deleteItem(item.pk, item.sk);
}

/** A log entry as the apps show it. */
export function toTaskUpdate(item: TableItem) {
  return {
    id: sortKeys.taskUpdate.idOf(item),
    taskId: item.taskId,
    kind: item.kind,
    text: item.text,
    actorUserId: item.actorUserId,
    createdAt: item.createdAt,
    ...(typeof item.driveItemId === "string" && { driveItemId: item.driveItemId }),
    ...(Array.isArray(item.mentions) && { mentions: item.mentions }),
    ...(typeof item.editedAt === "string" && { editedAt: item.editedAt }),
    ...(item.report ? { report: shownReport(item.report as { actions: StoredAction[]; askedBy: string }) } : {}),
    ...(item.change ? { change: item.change as TaskChange } : {}),
  };
}

/** What the manager suggested or did from a comment, as the apps show it (without its stored tool calls). */
function shownReport(report: { actions: StoredAction[]; askedBy: string }) {
  return { actions: report.actions.map(shownAction), askedBy: report.askedBy };
}

/** A task's comments, oldest first. */
export async function listTaskComments(pk: string, taskId: string): Promise<TableItem[]> {
  return (await queryByPk(pk, taskUpdatesPrefix(taskId))).filter((item) => item.kind === "comment");
}

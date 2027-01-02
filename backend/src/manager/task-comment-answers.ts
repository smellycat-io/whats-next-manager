import { CHAT_MANAGER_ID } from "life-dashboard-shared-types";
import { utcDay } from "../http/local-day";
import { type TableItem, getItem, queryByPk, updateItem } from "../db/client";
import { sortKeys } from "../db/keys";
import { HttpError, conflict, notFound } from "../http/errors";
import { type StoredAction, countReply } from "../lib/chats";
import { listProjectPeople } from "../lib/members";
import { ownKeyOf } from "../lib/own-key";
import { roleInSpace } from "../lib/space-access";
import { type Space, type SpaceRef, spaceFrom } from "../lib/spaces";
import type { CommentTarget } from "../lib/task-comments";
import { addTaskUpdate, taskUpdatesPrefix } from "../lib/tasks";
import { notifyTaskComment } from "../notify/task-comments";
import { undoAction } from "./actions";
import { type Choice, assertAsker, confirmActions, skipActions } from "./approvals";
import { spaceContext, taskPeopleWords } from "./context";
import { NAME_NEW_TASKS, SCREEN_WORDS } from "./conversation";
import { converse } from "./converse";
import { managerSettings } from "./settings";
import { type ToolContext, toolsFor } from "./tools";

/**
 * The manager answering `@manager` in a task's comments (COLLABORATION.md,
 * Task comments): it reads the task and its thread, answers as a comment
 * that mentions who asked, and any change it suggests waits on that
 * comment for their Do it or Skip, with Undo after. It works in the task's
 * space, with what everyone who sees the task can see, and counts as one
 * of the asker's manager replies (or uses their own key).
 */

const ANSWER_INSTRUCTIONS = `You're the AI manager in What's Next, a task app. Someone asked you something with @manager in a comment on the task below. Answer them in a few plain sentences, as a reply in that thread. Use the task, its comments, and the space's documents and tasks as you need. If they ask for changes, suggest them with your tools (update_task changes this task, add_task adds others); nothing happens until they confirm each one. ${NAME_NEW_TASKS} ${SCREEN_WORDS} Don't use markdown headings.`;

/** Where the manager answers about a task: its shared Project; or its owner's project, first Area, or Home. */
export function taskSpace(pk: string, task: TableItem): Space {
  if (pk.startsWith("PROJECT#")) return spaceFrom({ kind: "project", id: pk.slice("PROJECT#".length), ownerId: null });
  const ownerId = pk.slice("USER#".length);
  if (task.projectId) return spaceFrom({ kind: "project", id: task.projectId as string, ownerId });
  const areaId = (task.areaIds as string[] | undefined)?.[0];
  return spaceFrom(areaId ? { kind: "area", id: areaId, ownerId } : { kind: "home", id: ownerId, ownerId });
}

const refOf = (space: Space): SpaceRef => ({ kind: space.kind, id: space.id, ownerId: space.ownerId });

/** A task and its thread as the model reads it, ending with the question. */
function threadOf(taskId: string, task: TableItem, comments: TableItem[], question: TableItem, nameOf: (userId: string) => string): string {
  const line = (comment: TableItem) => `[${String(comment.createdAt).slice(0, 16).replace("T", " ")}] ${nameOf(comment.actorUserId as string)}: ${comment.text}`;
  const facts = [task.status, task.deadline && `due ${task.deadline}`, taskPeopleWords(task, nameOf)].filter(Boolean).join(", ");
  return [
    `## The task\n"${task.name}" (id ${taskId}): ${facts}\nDescription: ${(task.description as string | undefined) || "none"}`,
    `## Its comments\n${comments.map(line).join("\n")}`,
    `## The question to answer\n${line(question)}`,
  ].join("\n\n");
}

export async function answerTaskComment(pk: string, sk: string, now = new Date()): Promise<void> {
  const question = await getItem(pk, sk);
  if (!question || question.kind !== "comment" || question.actorUserId === CHAT_MANAGER_ID) return;
  const taskId = question.taskId as string;
  const task = await getItem(pk, sortKeys.task.for(taskId));
  if (!task) return;
  const askedBy = question.actorUserId as string;
  const space = taskSpace(pk, task);
  const reply = async (text: string, extra: Record<string, unknown> = {}) => {
    const posted = await addTaskUpdate(pk, taskId, { kind: "comment", text, actorUserId: CHAT_MANAGER_ID }, { mentions: [askedBy], ...extra });
    await notifyTaskComment(pk, posted.sk);
  };

  if ((await managerSettings(space)).engine !== "claude") return reply("This space's manager runs on Ollama, which can't answer in comments yet. Ask in the Manager view instead.");
  const role = await roleInSpace(space, askedBy);
  if (!role) return;
  // The asker's own key pays for it, uncounted (PRICING.md); otherwise it's one of their replies today.
  const ownKey = await ownKeyOf(askedBy);
  if (!ownKey) {
    try {
      await countReply(askedBy);
    } catch (error) {
      if (error instanceof HttpError) return reply(`${error.message}.`);
      throw error;
    }
  }

  // Everyone who sees the task reads the answer, so it uses only what all of them can see.
  const people = space.ownerId ? [] : await listProjectPeople(space.id);
  const readers = space.ownerId ? [space.ownerId] : people.map((person) => person.userId);
  const nameOf = (userId: string) =>
    userId === CHAT_MANAGER_ID ? "Manager" : ((people.find((person) => person.userId === userId)?.email as string | undefined) ?? (userId === space.ownerId ? "The owner" : "Someone"));
  const context = await spaceContext(space, (question.day as string | undefined) ?? utcDay(now), readers);
  const tools: ToolContext = { space, context, askedBy, role, actions: [], readsPdfs: false };
  const log = await queryByPk(pk, taskUpdatesPrefix(taskId));
  const comments = log.filter((entry) => entry.kind === "comment" && entry.sk !== sk);
  let text: string;
  try {
    text = await converse(tools, ANSWER_INSTRUCTIONS, threadOf(taskId, task, comments, question, nameOf), toolsFor(space), ownKey ?? undefined);
  } catch (error) {
    console.error("Answering a comment failed", error);
    return reply("I couldn't answer just now. Ask again in a bit.");
  }
  const report = tools.actions.length ? { actions: tools.actions, askedBy } : undefined;
  await reply(text || "Here's what I'd do.", report ? { report, managerSpace: refOf(space) } : {});
}

/** The manager's comment with changes waiting or made, and the space they're in. */
async function reportComment(target: CommentTarget, taskId: string, commentId: string): Promise<{ item: TableItem; report: { actions: StoredAction[]; askedBy: string }; space: Space }> {
  const item = await getItem(target.pk, sortKeys.taskUpdate.for(commentId));
  const report = item?.report as { actions: StoredAction[]; askedBy: string } | undefined;
  if (!item || item.taskId !== taskId || !report || !item.managerSpace) throw notFound("Comment");
  return { item, report, space: spaceFrom(item.managerSpace as SpaceRef) };
}

/** Do it or Skip on what the manager suggested in a comment, by the person who asked. */
export async function decideCommentReport(target: CommentTarget, taskId: string, commentId: string, userId: string, choice: Choice, doIt: boolean): Promise<TableItem> {
  const { item, report, space } = await reportComment(target, taskId, commentId);
  assertAsker(report.askedBy, userId);
  if (!doIt) return (await updateItem(item.pk, item.sk, { report: { ...report, actions: skipActions(report.actions, choice) } }))!;
  const { actions, failures } = await confirmActions(space, report.actions, choice, userId);
  const updated = await updateItem(item.pk, item.sk, { report: { ...report, actions } });
  if (failures.length) throw conflict(failures.join("; "));
  return updated!;
}

/** Undo on one change the manager made from a comment, by anyone who could make that change. */
export async function undoCommentAction(target: CommentTarget, taskId: string, commentId: string, userId: string, index: number): Promise<TableItem> {
  const { item, report, space } = await reportComment(target, taskId, commentId);
  const action = report.actions[index];
  if (!action) throw notFound("Change");
  await undoAction(space, action, userId);
  const actions = report.actions.map((each, at) => (at === index ? { ...each, status: "undone" as const } : each));
  return (await updateItem(item.pk, item.sk, { report: { ...report, actions } }))!;
}

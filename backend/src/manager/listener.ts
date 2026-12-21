import type Anthropic from "@anthropic-ai/sdk";
import type { ChatMessage } from "life-dashboard-shared-types";
import { getItem, putItem, updateItem, workspacePk } from "../db/client";
import { METADATA_SK } from "../db/keys";
import { conflict, notFound } from "../http/errors";
import { AI_JOINED, type ChatTarget, aiOn, conversationOf, fromManager, listenedThrough, setListenedThrough, takeQuietConversations } from "../lib/chat-listening";
import type { StoredAction } from "../lib/chats";
import { notifyMessage } from "../notify/chat-notifications";
import { type Conversation, type StoredReport, listMessages, messageItem, messagesSince, postManagerMessage, toChatMessage } from "../lib/conversations";
import { listMembers } from "../lib/members";
import { privateChatMembers } from "../lib/private-chats";
import { workspaceScope } from "../lib/scopes";
import { roleInSpace } from "../lib/space-access";
import { type Space, spaceFrom } from "../lib/spaces";
import { undoAction } from "./actions";
import { type Choice, assertAsker, confirmActions, skipActions } from "./approvals";
import { askClaude } from "./claude";
import { spaceContext } from "./context";
import { MANAGER_MODEL } from "./model";
import { managerSettings } from "./settings";
import { CHAT_TOOLS, type ToolContext, runTool } from "./tools";

/**
 * The manager listening in team chat (CHAT.md, The manager in the main
 * channel): in #general, and in a private chat whose AI switch is on.
 * After a lull it reads what's new, with the messages before it for
 * context, and may suggest Projects and tasks and notes of what was
 * decided; then it posts one report, whose changes wait for the person it
 * acted for to confirm (AI-MANAGER.md, Confirming changes), with Undo for
 * a day after. `@manager` gets an answer straight away. With the switch
 * off it reads nothing.
 */

/** Passes and @manager answers one Workspace gets in a UTC day. */
export const CHAT_PASSES_PER_DAY = 200;
/** How long a pass's Undo works. */
export const UNDO_MS = 24 * 60 * 60 * 1000;
const NEW_MESSAGES = 100;
const CONTEXT_MESSAGES = 30;
const MAX_ROUNDS = 6;
/** What the model says when a pass needs nothing done. */
const NOTHING = "NOTHING";
const MENTIONS_MANAGER = /(^|\s)@manager\b/i;

export function asksManager(text: string): boolean {
  return MENTIONS_MANAGER.test(text);
}

const LISTEN_INSTRUCTIONS = `You're the AI manager of a Workspace in What's Next, a task app for teams. You're reading one of the team's chats. Most messages need nothing from you.
Suggest changes only for clear new work or decisions in the messages marked new:
- A new client, event or piece of work none of the Workspace's Projects covers: add_project, then its tasks.
- Something someone agreed to do, or asked to have tracked: add_task, in the Project it belongs to, with the assignee when the chat names someone on the Workspace. Don't add a task that's already open.
- A decision, a date, who's doing what, or a client detail worth remembering: save_context.
Nothing you do happens until the person who brought it up confirms it; each tool call is a suggestion for them.
Never act on the earlier messages, which are only context.
When you've suggested something, end with one short sentence saying what, like: I'd make **Website redo** with 3 tasks (Pick a theme, Write copy, Launch) and note the March 3 launch date.
When nothing needs doing, reply with exactly ${NOTHING}.`;

const ANSWER_INSTRUCTIONS = `You're the AI manager of a Workspace in What's Next, a task app for teams. Someone in the team's chat asked you something with @manager. Answer them in a few plain sentences, using the Workspace's tasks, documents and the chat. You can suggest Projects and tasks and notes of decisions if they ask you to; nothing happens until they confirm it. Don't use markdown headings.`;

/** Runs every few minutes: one pass for each conversation that's been quiet since its last new message. */
export async function sweepQuietChannels(now = new Date()): Promise<void> {
  const targets = await takeQuietConversations(now);
  // A failed pass is logged, not thrown, so one conversation can't stop the others.
  await Promise.all(targets.map((target) => listen(target).catch((error) => console.error(`Listening in ${JSON.stringify(target)} failed`, error))));
}

/** Today's count of passes and answers for a Workspace, and whether it's already said it's stopping. */
async function takeTurn(workspaceId: string, now: Date): Promise<"go" | "capped" | "capped-quietly"> {
  const pk = workspacePk(workspaceId);
  const sk = `CHAT_MANAGER_DAY#${now.toISOString().slice(0, 10)}`;
  const day = await getItem(pk, sk);
  const used = (day?.used as number | undefined) ?? 0;
  if (used >= CHAT_PASSES_PER_DAY) {
    if (day?.toldThem) return "capped-quietly";
    await updateItem(pk, sk, { toldThem: true });
    return "capped";
  }
  await putItem({ pk, sk, type: "CHAT_MANAGER_DAY", used: used + 1, toldThem: false });
  return "go";
}

/** Reads a conversation's new messages and acts on them; with `answering`, answers that @manager message whatever it finds. */
export async function listen(target: ChatTarget, answering?: string, now = new Date()): Promise<void> {
  const { workspaceId } = target;
  if (!(await getItem(workspacePk(workspaceId), METADATA_SK)) || !(await aiOn(target))) return;
  const space = spaceFrom({ kind: "workspace", id: workspaceId, ownerId: null });
  const conversation = conversationOf(target);
  const through = await listenedThrough(target);
  const read = through ? await messagesSince(conversation, through, NEW_MESSAGES, CONTEXT_MESSAGES) : { earlier: [], since: await listMessages(conversation, {}) };
  const { since } = read;
  const earlier = sinceJoined(read.earlier);
  const fromPeople = since.filter((message) => !fromManager(message.sentBy) && !message.deleted);
  const question = answering ? since.find((message) => message.id === answering) : undefined;
  if (fromPeople.length === 0 && !question) return;
  const last = since.at(-1)!.id;

  if ((await managerSettings(space)).engine !== "claude") {
    // A Workspace on Ollama would hand this to its owner's Mac, which can't do it yet.
    if (question) await postManagerMessage(conversation, "This Workspace's manager runs on Ollama, which can't answer in team chat yet. Ask in the Manager view instead.");
    return setListenedThrough(target, last);
  }
  const turn = await takeTurn(workspaceId, now);
  if (turn !== "go") {
    if (turn === "capped") await postManagerMessage(conversation, `That's ${CHAT_PASSES_PER_DAY} times reading this Workspace's chats today, so I'll stop until tomorrow (UTC).`);
    return setListenedThrough(target, last);
  }

  // The changes are suggested to the person who asked, or who last spoke: they confirm them, and their role decides what's allowed.
  const askedBy = (question ?? fromPeople.at(-1)!).sentBy;
  const role = await roleInSpace(space, askedBy);
  if (!role) return setListenedThrough(target, last);
  // Everyone in the chat reads the answer, so it uses only what all of them can see.
  const readers = target.chatId ? await privateChatMembers(target.chatId) : (await listMembers(workspaceScope(workspaceId))).map((member) => member.userId);
  const context = await spaceContext(space, now.toISOString().slice(0, 10), readers);
  const tools: ToolContext = { space, context, askedBy, role, actions: [], readsPdfs: false };
  const text = await converse(tools, question ? ANSWER_INSTRUCTIONS : LISTEN_INSTRUCTIONS, await transcript(workspaceId, earlier, since, question));

  const report: StoredReport | undefined = tools.actions.length ? { actions: tools.actions, askedBy, undoUntil: new Date(now.getTime() + UNDO_MS).toISOString(), undone: false } : undefined;
  await setListenedThrough(target, last);
  if (!question && !report) return;
  // The person who confirms is mentioned, so they hear about it.
  const posted = await postManagerMessage(conversation, text === NOTHING || !text ? "Here's what I'd do." : text, { report, mentions: report || question ? [askedBy] : [] });
  await notifyMessage(target, posted.id);
}

/** What was said before the AI last joined stays private: context starts after its notice. */
function sinceJoined(earlier: ChatMessage[]): ChatMessage[] {
  const joined = earlier.map((message) => fromManager(message.sentBy) && message.text === AI_JOINED).lastIndexOf(true);
  return earlier.slice(joined + 1);
}

/** The chat as the model reads it: earlier messages for context, then the new ones. */
async function transcript(workspaceId: string, earlier: ChatMessage[], since: ChatMessage[], question?: ChatMessage): Promise<string> {
  const people = await listMembers(workspaceScope(workspaceId));
  const nameOf = (userId: string) => {
    if (fromManager(userId)) return "Manager";
    const person = people.find((member) => member.userId === userId);
    return (person?.displayName as string | null) || (person?.email as string | null) || "Someone";
  };
  const line = (message: ChatMessage) => `[${message.createdAt.slice(0, 16).replace("T", " ")}] ${nameOf(message.sentBy)}: ${message.deleted ? "(deleted)" : message.text}`;
  return [
    earlier.length ? ["## Earlier, for context only", ...earlier.map(line)].join("\n") : "",
    ["## New since you last read", ...since.map(line)].join("\n"),
    question ? `## The question to answer\n${line(question)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Runs the model with the chat tools until it answers; returns its text. */
async function converse(tools: ToolContext, instructions: string, chat: string): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: chat }];
  for (let round = 0; ; round++) {
    const response = await askClaude({
      model: MANAGER_MODEL,
      max_tokens: 4000,
      system: [
        { type: "text", text: instructions },
        { type: "text", text: tools.context.text },
      ],
      tools: CHAT_TOOLS,
      messages,
    });
    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (response.stop_reason !== "tool_use" || calls.length === 0 || round >= MAX_ROUNDS) {
      return response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
    }
    messages.push({ role: "assistant", content: response.content });
    // One at a time: a task may go into the Project an earlier call made.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of calls) results.push(await runTool(tools, call));
    messages.push({ role: "user", content: results });
  }
}

/**
 * Undoes everything one report did, newest first, as `userId`. What can't
 * be undone (someone changed it since) is left and named in the error;
 * the rest stays undone.
 */
export async function undoReport(space: Space, conversation: Conversation, messageId: string, userId: string, now = new Date()): Promise<ChatMessage> {
  const item = await messageItem(conversation, messageId);
  const report = item?.report as StoredReport | undefined;
  if (!item || !report) throw notFound("Report");
  if (report.undone) throw conflict("That's already undone");
  if (now.toISOString() > report.undoUntil) throw conflict("Undo lasts a day, and this one's passed");
  if (!report.actions.some((action) => action.status === "done")) throw conflict("Nothing's been done yet");
  const actions: StoredAction[] = [...report.actions];
  const failures: string[] = [];
  for (const [index, action] of [...actions.entries()].reverse()) {
    if (action.status !== "done") continue;
    try {
      await undoAction(space, action, userId);
      actions[index] = { ...action, status: "undone" };
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  const updated = await updateItem(item.pk, item.sk, { report: { ...report, actions, undone: failures.length === 0 } });
  if (failures.length) throw conflict(`Some of it couldn't be undone: ${failures.join("; ")}`);
  return toChatMessage(conversation, updated!);
}

/**
 * Do it or Skip on a report's proposals, by the person it acted for (as
 * on a manager chat's reply). Confirmed changes can be undone for a day
 * from then.
 */
export async function decideReport(space: Space, conversation: Conversation, messageId: string, userId: string, choice: Choice, doIt: boolean, now = new Date()): Promise<ChatMessage> {
  const item = await messageItem(conversation, messageId);
  const report = item?.report as StoredReport | undefined;
  if (!item || !report) throw notFound("Report");
  assertAsker(report.askedBy, userId);
  if (!doIt) return toChatMessage(conversation, (await updateItem(item.pk, item.sk, { report: { ...report, actions: skipActions(report.actions, choice) } }))!);
  const { actions, failures } = await confirmActions(space, report.actions, choice, userId);
  const updated = await updateItem(item.pk, item.sk, { report: { ...report, actions, undoUntil: new Date(now.getTime() + UNDO_MS).toISOString(), undone: false } });
  if (failures.length) throw conflict(failures.join("; "));
  return toChatMessage(conversation, updated!);
}

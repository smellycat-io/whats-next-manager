import type Anthropic from "@anthropic-ai/sdk";
import type { DeskGap, DeskReport, ManagerEngine } from "life-dashboard-shared-types";
import { type TableItem, deleteItem, queryByPk, updateItem } from "../db/client";
import type { StoredAction } from "../lib/chats";
import { sortKeys } from "../db/keys";
import { deskItem, recordGaps } from "../lib/desks";
import { driveItems } from "../lib/drive";
import type { Space } from "../lib/spaces";
import { spaceTasks } from "../lib/space-tasks";
import { addTaskUpdate, taskUpdatesPrefix } from "../lib/tasks";
import { type ActionContext, ToolInputError, addNote, asToolInput, assertAskerCan, record } from "./actions";
import type { SpaceContext } from "./context";

/**
 * A desk's manager (DESKS.md, How it works): the space's manager with the
 * desk added to its context, and write_report to file a report in the
 * desk's folder under Documents › Desks.
 */

/** The desk a chat belongs to, as its manager knows it; a gap check's chat only looks and records what's missing. */
export interface DeskRef {
  id: string;
  name: string;
  gapCheck?: boolean;
  /** Which model answers: only Claude searches the web. */
  engine?: ManagerEngine;
}

/** Claude's web search (DESKS.md, Outside research): a few searches a reply, with dynamic filtering. */
export const WEB_SEARCH_TOOL: Anthropic.WebSearchTool20260318 = { type: "web_search_20260318", name: "web_search", max_uses: 8 };

/** Whether a reply may search the web: a desk's own chats on Claude, never a gap check or the space's chats. */
export const searchesWeb = (desk: DeskRef | undefined) => Boolean(desk && !desk.gapCheck && desk.engine === "claude");

const WEB_INSTRUCTIONS: Record<ManagerEngine, string> = {
  claude:
    "For a report that needs outside facts (law, rules, how others do it), search the web with web_search, and list each page you used in write_report's sources as kind web, with its url as the id and its title. Don't search for what the space's documents already answer.",
  ollama: "You can't search the web here, so a report draws on the space's documents and tasks alone: say so in it.",
};

/** What a gap check asks (DESKS.md, How it works); the chat shows it as its first message. */
export const GAP_CHECK_QUESTION = "Check for gaps";

const GAP_CHECK_INSTRUCTIONS = `This chat is a gap check. Compare what the desk covers with the space's Documents (read what you need) and the desk's tasks, and find what's missing:
- a research gap: something the desk covers that nothing written answers yet;
- a task gap: something it covers that no task plans for.
Keep each one to a short sentence, and list at most eight, the most important first. Don't list what's already covered. Call record_gaps once with all of them (an empty list if there are none), then answer in two lines: how many you found and the biggest one.`;

export const RECORD_GAPS_TOOL: Anthropic.Tool = {
  name: "record_gaps",
  description: "Records this gap check's findings on the desk, in place of the last check's.",
  input_schema: {
    type: "object",
    properties: {
      gaps: {
        type: "array",
        items: { type: "object", properties: { text: { type: "string" }, kind: { type: "string", enum: ["research", "task"] } }, required: ["text", "kind"] },
      },
    },
    required: ["gaps"],
  },
};

/** The tools a gap check has: it reads, and records its findings. */
export const GAP_CHECK_TOOLS = (readTools: Anthropic.Tool[]) => [...readTools, RECORD_GAPS_TOOL];

/** Saves a gap check's findings on its desk, at once: they're findings, not a change to the space. */
export async function recordGapsTool(actions: ActionContext, input: Record<string, unknown>): Promise<string> {
  const desk = actions.context.desk;
  if (!desk?.gapCheck) throw new ToolInputError("record_gaps works only in a desk's gap check");
  const findings = listOf(input, "gaps").flatMap((gap) => {
    const text = textOf(gap, "text");
    return text && (gap.kind === "research" || gap.kind === "task") ? [{ text, kind: gap.kind as DeskGap["kind"] }] : [];
  });
  const kept = await recordGaps(actions.space, desk.id, findings);
  return `Recorded ${kept} gap${kept === 1 ? "" : "s"} on the desk.`;
}

/** Enough of each task's progress log to know where it stands. */
const UPDATES_PER_TASK = 3;
const NOTES_MAX_CHARS = 600;

export const WRITE_REPORT_TOOL: Anthropic.Tool = {
  name: "write_report",
  description:
    "Files a report for this desk in its folder under Documents › Desks: a Markdown note with a few summary points, each naming the document or task it came from, and every document and task you read for it. Read what you cite first.",
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string", description: "The report's title." },
      body: { type: "string", description: "The report, in Markdown. End with what the space still has to decide." },
      summary: {
        type: "array",
        description: "Three to six short points.",
        items: { type: "object", properties: { text: { type: "string" }, source_id: { type: "string", description: "The id of the document or task it came from." } }, required: ["text"] },
      },
      sources: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["document", "task", "web"] },
            id: { type: "string", description: "A document's or task's id, or a web page's URL." },
            title: { type: "string", description: "A web page's title." },
          },
          required: ["kind", "id"],
        },
      },
    },
    required: ["name", "body", "summary", "sources"],
  },
};

const clip = (text: string) => (text.length > NOTES_MAX_CHARS ? `${text.slice(0, NOTES_MAX_CHARS - 1)}…` : text);

/** A desk task's line: where it stands, its notes and its latest progress. */
async function deskTaskLines(task: TableItem): Promise<string[]> {
  const id = sortKeys.task.idOf(task);
  const updates = (await queryByPk(task.pk, taskUpdatesPrefix(id))).slice(-UPDATES_PER_TASK);
  const details = [task.status as string, task.deadline && `due ${task.deadline}`, `id ${id}`].filter(Boolean).join(", ");
  return [
    `- ${task.name} (${details})`,
    ...(task.description ? [`  Notes: ${clip(task.description as string)}`] : []),
    ...updates.map((update) => `  Progress ${(update.createdAt as string).slice(0, 10)}: ${clip(update.text as string)}`),
  ];
}

/** Adds the chat's desk to the manager's context: what it covers, its tasks, and its reports so far. */
export async function withDesk(space: Space, context: SpaceContext, deskId: string, { gapCheck = false, engine }: { gapCheck?: boolean; engine?: ManagerEngine } = {}): Promise<SpaceContext> {
  const desk = await deskItem(space, deskId);
  const tasks = (await spaceTasks(space, context.projects)).filter(({ task }) => task.deskId === deskId && !task.completed);
  const reports = (await driveItems(space.drive))
    .filter((item) => item.kind === "note" && desk.folderId && item.parentId === desk.folderId)
    .sort((a, b) => (b.createdAt as string).localeCompare(a.createdAt as string));
  const name = desk.name as string;
  const text = [
    `## This chat is the ${name} desk's`,
    `You're the manager of the "${name}" desk, one part of this space's work. Stay on what it covers; say when a question belongs elsewhere.`,
    `What it covers: ${(desk.covers as string | undefined) || "(not written yet)"}`,
    "When asked for a report, read the documents and tasks it needs, then file it with write_report. Like any change, it waits for the person's OK.",
    ...(engine && !gapCheck ? [WEB_INSTRUCTIONS[engine]] : []),
    `### Its open tasks (${tasks.length})`,
    ...(tasks.length ? (await Promise.all(tasks.map(({ task }) => deskTaskLines(task)))).flat() : ["None."]),
    `### Its reports (${reports.length})`,
    ...(reports.length ? reports.map((report) => `- ${report.name} [${(report.createdAt as string).slice(0, 10)}] id: ${space.drive.items.idOf(report)}`) : ["None yet."]),
    ...(gapCheck ? ["", GAP_CHECK_INSTRUCTIONS] : []),
  ];
  return { ...context, desk: { id: deskId, name, gapCheck, engine }, text: `${context.text}\n${text.join("\n")}` };
}

function listOf(input: Record<string, unknown>, field: string): Record<string, unknown>[] {
  const value = input[field];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "object" || entry === null)) throw new ToolInputError(`${field} must be a list`);
  return value as Record<string, unknown>[];
}

const textOf = (entry: Record<string, unknown>, field: string): string | null => (typeof entry[field] === "string" && (entry[field] as string).trim()) || null;

/**
 * Files a report in its desk's folder: a note with its summary, sources and
 * the AI jobs its reply used, recorded so Undo can take it back. The desk
 * comes from the chat (desk_id, added when it was proposed), so a renamed
 * desk's report still lands in its folder.
 */
export async function writeReport(actions: ActionContext, input: Record<string, unknown>, id?: string): Promise<string> {
  const deskId = textOf(input, "desk_id");
  if (!deskId) throw new ToolInputError("write_report works only in a desk's chat");
  const desk = await asToolInput(() => deskItem(actions.space, deskId));
  const name = textOf(input, "name");
  const body = textOf(input, "body");
  if (!name || !body) throw new ToolInputError("name and body are required");
  const summary: DeskReport["summary"] = listOf(input, "summary").flatMap((point) => {
    const text = textOf(point, "text");
    return text ? [{ text, sourceId: textOf(point, "source_id") }] : [];
  });
  const sources: DeskReport["sources"] = listOf(input, "sources").flatMap((source): DeskReport["sources"] => {
    const id = textOf(source, "id");
    if (!id) return [];
    if (source.kind === "document" || source.kind === "task") return [{ kind: source.kind, id }];
    // A web page is kept only with a real link.
    return source.kind === "web" && /^https?:\/\//.test(id) ? [{ kind: "web", id, title: textOf(source, "title") ?? id }] : [];
  });
  const noteId = await addNote(actions, { name, body, folderId: (desk.folderId as string | undefined) ?? undefined }, id);
  await updateItem(actions.space.drive.pk, actions.space.drive.items.for(noteId), { deskId, summary, sources, jobsUsed: actions.jobsUsed ?? null });
  // The note it made is this report: recorded as one, so the reply says so and Undo deletes it.
  const made = actions.actions.pop()!;
  record(actions, { ...made, kind: "report" });
  return `Filed the report "${name}" in Documents › Desks › ${desk.name as string} (report_id ${noteId}).`;
}

export const ATTACH_REPORT_TOOL: Anthropic.Tool = {
  name: "attach_report",
  description:
    "Attaches one of this desk's reports to a task on the desk that it answers, with a line on what it answers. Everyone on the task sees it. A report you're writing in this reply can be attached by the id write_report promised.",
  input_schema: {
    type: "object",
    properties: {
      task_id: { type: "string" },
      report_id: { type: "string" },
      note: { type: "string", description: "One line on what the report answers for this task." },
    },
    required: ["task_id", "report_id", "note"],
  },
};

/** The tools only a desk's manager has. */
export const DESK_TOOLS = [WRITE_REPORT_TOOL, ATTACH_REPORT_TOOL];

/** One of the desk's tasks the person sees, by id. */
async function deskTask(actions: ActionContext, deskId: string, taskId: string | null): Promise<TableItem | undefined> {
  if (!taskId) return undefined;
  return (await spaceTasks(actions.space, actions.context.projects)).find(({ task }) => task.deskId === deskId && sortKeys.task.idOf(task) === taskId)?.task;
}

/** The task's name, for the proposal the person reads ("Attach the report to: …"). */
export async function deskTaskName(actions: ActionContext, input: Record<string, unknown>): Promise<string | undefined> {
  const deskId = textOf(input, "desk_id");
  return deskId ? ((await deskTask(actions, deskId, textOf(input, "task_id")))?.name as string | undefined) : undefined;
}

/**
 * Attaches a report to one of the desk's tasks (DESKS.md, How it works): a
 * "report" entry in its progress log, and the task remembers the report so
 * its row says "Report attached". Undo takes both back.
 */
export async function attachReport(actions: ActionContext, input: Record<string, unknown>): Promise<string> {
  const deskId = textOf(input, "desk_id");
  if (!deskId) throw new ToolInputError("attach_report works only in a desk's chat");
  assertAskerCan(actions.role, "tasks:edit");
  const task = await deskTask(actions, deskId, textOf(input, "task_id"));
  if (!task) throw new ToolInputError("That task isn't on this desk");
  const reportId = textOf(input, "report_id");
  const report = reportId ? (await driveItems(actions.space.drive)).find((item) => actions.space.drive.items.idOf(item) === reportId && item.kind === "note") : undefined;
  if (!report) throw new ToolInputError("There's no report with that report_id");
  const taskId = sortKeys.task.idOf(task);
  const update = await addTaskUpdate(task.pk, taskId, { kind: "report", text: textOf(input, "note") ?? `Report: ${report.name as string}`, actorUserId: actions.askedBy }, { driveItemId: reportId });
  await updateItem(task.pk, task.sk, { reportId });
  record(actions, { kind: "report_attach", fields: { name: task.name as string }, resultId: update.sk, previous: { taskPk: task.pk, taskSk: task.sk, reportId: (task.reportId as string | undefined) ?? "" } });
  return `Attached "${report.name as string}" to "${task.name as string}".`;
}

/** Takes an attached report back off its task: the progress entry, and the report it remembers. */
export async function undoReportAttach(action: StoredAction): Promise<void> {
  const { taskPk, taskSk, reportId } = action.previous ?? {};
  if (!taskPk || !taskSk || !action.resultId) return;
  await deleteItem(taskPk, action.resultId);
  await updateItem(taskPk, taskSk, { reportId: reportId || null });
}

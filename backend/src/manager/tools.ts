import { randomUUID } from "crypto";
import type Anthropic from "@anthropic-ai/sdk";
import mammoth from "mammoth";
import { TASK_STATUSES, type TaskStatus } from "life-dashboard-shared-types";
import { readXlsxSheets, sheetsAsText, zipEntries, ZipError } from "life-dashboard-task-rules";
import { TableItem, updateItem } from "../db/client";
import { driveItems, toDriveItem } from "../lib/drive";
import { IMAGE_TYPES, TEXT_TYPE, WORD_TYPE, XLSX_TYPE, ZIP_TYPES, inflateRaw } from "../lib/file-types";
import type { Space } from "../lib/spaces";
import { fileKey, readFile } from "../storage/files";
import {
  type ActionContext,
  type NewRow,
  type TaskChanges,
  ToolInputError,
  addFolder, addNote, moveDocument, unzipDocument,
  addProject,
  addTask,
  addTrackerRows,
  changeTask,
  importTracker,
  proposedTaskAssignee,
  proposedTaskChange,
  readTask,
  readTracker,
  saveContext,
  updateTrackerRows,
} from "./actions";
import type { StoredAction } from "../lib/chats";
import type { ProjectRole } from "../lib/project-roles";
import { nameOf, seesDocument, spaceContext } from "./context";
import { CREATING_TOOLS, addArea, addPersonalProject, addWorkspace, addWorkspaceProject, namedSpace, plannedSpace, propose, reaches, reachingTools } from "./home";
import { DESK_TOOLS, type DeskRef, GAP_CHECK_TOOLS, attachReport, deskTaskName, recordGapsTool, writeReport } from "./desk";

// What one tool result may carry, kept well inside the request limits.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_TEXT_CHARS = 200_000;
// A Word file's or spreadsheet's text is kept on its item once extracted; DynamoDB items cap at 400 KB.
const MAX_EXTRACT_BYTES = 300_000;
const SEARCH_RESULTS = 10;

export const MANAGER_TOOLS: Anthropic.Tool[] = [
  {
    name: "read_document",
    description:
      "Opens one item from the space's Documents by its id: a note's text, a file's contents (PDFs, images, Word and text files), or a folder's list of items. Read a document before relying on what it says.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string", description: "The item's id from the Documents outline or a search." } },
      required: ["id"],
    },
  },
  {
    name: "search_documents",
    description: "Finds documents whose name or text contains every given word (case doesn't matter). Files are matched by name, and Word files also by text once read.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "One or more words to look for." } },
      required: ["query"],
    },
  },
  {
    name: "add_task",
    description: "Adds a task for the person asking, once they confirm it. Use for action items, follow-ups and anything someone asks to have tracked.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Short, starting with a verb." },
        description: { type: "string" },
        deadline: { type: "string", description: "YYYY-MM-DD, only if there's a real date." },
        importance: { type: "integer", minimum: 1, maximum: 10, description: "1 is most important. Always give one: your best guess from deadlines, money, people waiting, and the space's other tasks." },
        assignee_email: { type: "string", description: "Shared spaces only: one of the space's people." },
        estimated_cost: { type: "number", minimum: 0, description: "What it will cost in dollars, only if the conversation gives an amount." },
        cost_unknown: { type: "boolean", description: "True when it will cost money but nobody knows how much yet (insurance, a venue, a repair). It's then asked about in open questions until someone gives an estimate." },
        project_id: { type: "string", description: "Workspaces only (required there): the Project the task goes into." },
        tracker_row_id: { type: "string", description: "Shared spaces only: the tracker row this task carries out, to link them." },
      },
      required: ["name"],
    },
  },
  {
    name: "read_task",
    description: "A task in full: its fields, description, every comment and its latest progress. Read it before changing a task or answering about one.",
    input_schema: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"] },
  },
  {
    name: "update_task",
    description:
      "Changes a task that's already there, once the person asking confirms it: rename it, rewrite its description, move its deadline, reprioritize it, move it along or mark it done, change its Lead or who's Involved, set its costs, put it on a desk or in a program, or set what it waits on. Give its task_id from the open tasks and only what changes; null clears a field. It can't delete tasks.",
    input_schema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        name: { type: "string", description: "A new name, short, starting with a verb." },
        description: { type: ["string", "null"] },
        deadline: { type: ["string", "null"], description: "YYYY-MM-DD." },
        importance: { type: ["integer", "null"], minimum: 1, maximum: 10, description: "1 is most important." },
        status: { type: "string", enum: [...TASK_STATUSES], description: "Done marks it done; any other reopens it." },
        assignee_email: { type: ["string", "null"], description: "The Lead, who sees it through. Shared spaces only: one of the space's people who can take tasks, or someone invited who hasn't joined yet." },
        involved_emails: {
          type: "array",
          items: { type: "string" },
          description: "Everyone else Involved, never the Lead. Shared spaces only: the space's people, or people invited who haven't joined. Replaces the whole list (read_task shows who's on it now); [] clears it.",
        },
        estimated_cost: { type: ["number", "null"], minimum: 0 },
        actual_cost: { type: ["number", "null"], minimum: 0 },
        cost_unknown: { type: "boolean" },
        desk_id: { type: ["string", "null"], description: "One of the project's or its Workspace's desks." },
        program_id: { type: ["string", "null"], description: "A Programs row on its project's tracker." },
        waits_on: {
          type: "array",
          items: { type: "string" },
          description:
            "What it waits on before it can start (the app's \"Waits on\"): other tasks where it lives, each by name or task_id. Replaces the whole list, so include any it already waits on that should stay (read_task shows them); [] clears it. If a name matches several tasks you're told which: ask the person which one they mean.",
        },
      },
      required: ["task_id"],
    },
  },
  {
    name: "add_project",
    description: "Workspaces only: makes a new Project in the Workspace, for a client or piece of work none of its Projects covers. Returns its project_id for tasks and tracker rows.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string", description: "Short, like the Workspace's other Projects' names." } },
      required: ["name"],
    },
  },
  {
    name: "add_note",
    description: "Saves a new Markdown note in the space's Documents, such as a summary or meeting notes.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        body: { type: "string", description: "The note, in Markdown." },
        folder_id: { type: "string", description: "A folder to put it in; the top of Documents if left out." },
      },
      required: ["name", "body"],
    },
  },
  {
    name: "add_folder",
    description: "Makes a folder in the space's Documents, inside another folder when given. Returns its folder_id. Check the Documents outline first and reuse a folder that already fits.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        parent_folder_id: { type: "string", description: "A folder to put it in; the top of Documents if left out." },
      },
      required: ["name"],
    },
  },
  {
    name: "move_document",
    description: "Moves a document, file or folder into a folder in the space's Documents, or to the top when no folder is given.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The item's id from the Documents outline or the attachment list." },
        folder_id: { type: "string", description: "The folder to move it into; the top of Documents if left out." },
      },
      required: ["id"],
    },
  },
  {
    name: "unzip_file",
    description:
      "Unzips a .zip file in the space's Documents into a new folder named after it, keeping the zip's own folders. Returns the new folder's folder_id; read it to see what came out. The zip itself stays.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The .zip file's id from the Documents outline or the attachment list." },
        folder_id: { type: "string", description: "The folder to unzip into; beside the zip if left out." },
      },
      required: ["id"],
    },
  },
  {
    name: "read_tracker",
    description: "Reads a project tracker: every row with its row_id, tab, section and cells. Read it before adding or updating rows.",
    input_schema: { type: "object", properties: { project_id: { type: "string", description: "Workspaces only: one of its Projects, for that Project's tracker. Leave out for the Workspace's own." } }, required: [] },
  },
  {
    name: "add_tracker_rows",
    description: "Adds rows to a project tracker. Cells are keyed by column id (from the tracker template in your instructions); every row needs a name.",
    input_schema: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "Workspaces only: one of its Projects, for that Project's tracker. Leave out for the Workspace's own." },
        rows: {
          type: "array",
          items: {
            type: "object",
            properties: {
              tab: { type: "string", enum: ["programs", "assets"] },
              led_by: { type: "string", description: "Programs only: who leads it, for a row in a 'Led by …' section." },
              cells: { type: "object", additionalProperties: { type: "string" } },
            },
            required: ["tab", "cells"],
          },
        },
      },
      required: ["rows"],
    },
  },
  {
    name: "update_tracker_rows",
    description: "Changes rows in a project tracker. Each row's cells merge into what's there; a blank cell clears that column. Give the whole new text of each cell you change (for example the Notes with the new facts and the new date added to Sources).",
    input_schema: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "Workspaces only: one of its Projects, for that Project's tracker. Leave out for the Workspace's own." },
        rows: {
          type: "array",
          items: {
            type: "object",
            properties: { row_id: { type: "string" }, cells: { type: "object", additionalProperties: { type: "string" } } },
            required: ["row_id", "cells"],
          },
        },
      },
      required: ["rows"],
    },
  },
  {
    name: "import_tracker",
    description: "Fills an empty project tracker from a tracker spreadsheet (.xlsx) in Documents, shaped like the template: one sheet per tab. Only for an empty tracker.",
    input_schema: {
      type: "object",
      properties: { document_id: { type: "string" }, project_id: { type: "string", description: "Workspaces only: one of its Projects, for that Project's tracker. Leave out for the Workspace's own." } },
      required: ["document_id"],
    },
  },
];

/** Team chat's own tool (CHAT.md): what #general decided goes into the month's Chat notes. */
const SAVE_CONTEXT_TOOL: Anthropic.Tool = {
  name: "save_context",
  description: "Adds to this month's Chat notes in the Workspace's Documents: a decision, a date, who's doing what, or a client detail from the chat, so later chats with the manager know it. One or two plain sentences.",
  input_schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
};

/** What the manager can do in #general (CHAT.md): make Projects, make and change tasks, and note what was decided. */
export const CHAT_TOOLS: Anthropic.Tool[] = [...MANAGER_TOOLS.filter((tool) => ["add_project", "add_task", "read_task", "update_task"].includes(tool.name)), SAVE_CONTEXT_TOOL];

/** What a tool run needs: the space, who asked, and the actions the reply has taken. */
export interface ToolContext extends ActionContext {
  /** Whether the model reads PDFs itself (Claude does; the local model doesn't yet). */
  readsPdfs: boolean;
}

type ToolContent = Anthropic.ToolResultBlockParam["content"];

function stringField(input: Record<string, unknown>, name: string, required = false): string | undefined {
  const value = input[name];
  if (value === undefined || value === null || value === "") {
    if (required) throw new ToolInputError(`${name} is required`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`${name} must be text`);
  return value.trim();
}

/** A Word file's text. */
async function wordText(bytes: Uint8Array): Promise<string> {
  return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
}

/** A spreadsheet's sheets as tab-separated text. */
async function spreadsheetText(bytes: Uint8Array): Promise<string> {
  return sheetsAsText(await readXlsxSheets(bytes, inflateRaw));
}

/** A file's text, extracted once and kept on its item, and whether it was cut to fit. */
async function extractedText(space: Space, item: TableItem, extract: (bytes: Uint8Array) => Promise<string>): Promise<{ text: string; truncated: boolean }> {
  if (typeof item.extract === "string") return { text: item.extract, truncated: item.extractTruncated === true };
  const value = await extract(await readFile(fileKey(space.drive.items.idOf(item))));
  let text = value;
  while (Buffer.byteLength(text) > MAX_EXTRACT_BYTES) text = text.slice(0, Math.floor(text.length * 0.9));
  const truncated = text.length < value.length;
  await updateItem(space.pk, item.sk, { extract: text, extractTruncated: truncated });
  return { text, truncated };
}

/** How many of a zip's files read_document lists. */
const ZIP_LISTED = 100;

async function readDocument(tools: ToolContext, id: string): Promise<ToolContent> {
  const { drive } = tools.space;
  const all = (await driveItems(drive)).filter((item) => seesDocument(tools.context, drive.items.idOf(item)));
  const item = all.find((candidate) => drive.items.idOf(candidate) === id);
  if (!item) return `No document has the id ${id}.`;
  const name = item.name as string;
  if (item.kind === "folder") {
    const inside = all.filter((other) => other.parentId === id).map((other) => `- ${other.name} [${other.kind}] id: ${drive.items.idOf(other)}`);
    return inside.length ? `Folder "${name}" holds:\n${inside.join("\n")}` : `Folder "${name}" is empty.`;
  }
  if (item.kind === "note") return `Note "${name}":\n\n${(item.body as string) || "(empty)"}`;
  if (item.uploadState !== "ready") return `"${name}" is still uploading.`;

  const mimeType = item.mimeType as string;
  const size = item.size as number;
  const unreadable = `"${name}" is a ${mimeType} file, which can't be read here; only its name is known.`;
  if ((IMAGE_TYPES as readonly string[]).includes(mimeType)) {
    if (size > MAX_IMAGE_BYTES) return `"${name}" is too large an image to look at (over 5 MB).`;
    const data = Buffer.from(await readFile(fileKey(id))).toString("base64");
    return [
      { type: "text", text: `Image "${name}":` },
      { type: "image", source: { type: "base64", media_type: mimeType as (typeof IMAGE_TYPES)[number], data } },
    ];
  }
  if (mimeType === "application/pdf") {
    if (!tools.readsPdfs) return `"${name}" is a PDF, which can't be read this way yet; only its name is known.`;
    if (size > MAX_PDF_BYTES) return `"${name}" is too large a PDF to read (over 20 MB).`;
    const data = Buffer.from(await readFile(fileKey(id))).toString("base64");
    return [
      { type: "text", text: `PDF "${name}":` },
      { type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: name },
    ];
  }
  if (mimeType === WORD_TYPE || mimeType === XLSX_TYPE) {
    const { text, truncated } = await extractedText(tools.space, item, mimeType === WORD_TYPE ? wordText : spreadsheetText);
    return `${mimeType === WORD_TYPE ? "Word file" : "Spreadsheet"} "${name}" (id: ${id})${truncated ? " (only its first part)" : ""}:\n\n${text}`;
  }
  if (ZIP_TYPES.includes(mimeType)) {
    let inside;
    try {
      inside = zipEntries(await readFile(fileKey(id)), inflateRaw).filter((entry) => !entry.path.endsWith("/"));
    } catch (error) {
      if (error instanceof ZipError) return `Zip "${name}" (id: ${id}) can't be opened: ${error.message}.`;
      throw error;
    }
    const listed = inside.slice(0, ZIP_LISTED).map((entry) => `- ${entry.path} (${Math.ceil(entry.size / 1024)} KB)`);
    const more = inside.length > ZIP_LISTED ? `\n…and ${inside.length - ZIP_LISTED} more` : "";
    return `Zip "${name}" (id: ${id}) holds ${inside.length} file${inside.length === 1 ? "" : "s"}; unzip_file puts them in Documents to read:\n${listed.join("\n")}${more}`;
  }
  if (TEXT_TYPE.test(mimeType)) {
    const text = new TextDecoder().decode(await readFile(fileKey(id)));
    const cut = text.length > MAX_TEXT_CHARS;
    return `File "${name}"${cut ? " (only its first part)" : ""}:\n\n${cut ? text.slice(0, MAX_TEXT_CHARS) : text}`;
  }
  return unreadable;
}

async function searchDocuments(tools: ToolContext, query: string): Promise<string> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Give at least one word to search for.";
  const { drive } = tools.space;
  const hits = (await driveItems(drive)).filter((item) => {
    if (!seesDocument(tools.context, drive.items.idOf(item))) return false;
    const text = [item.name, item.body, item.extract].filter((part) => typeof part === "string").join("\n").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  if (hits.length === 0) return `Nothing matches "${query}".`;
  const lines = hits.slice(0, SEARCH_RESULTS).map((item) => {
    const shown = toDriveItem(drive, item);
    const text = ((item.body ?? item.extract ?? "") as string).replace(/\s+/g, " ");
    const at = text.toLowerCase().indexOf(words[0]);
    const snippet = at >= 0 ? ` — "…${text.slice(Math.max(0, at - 60), at + 100)}…"` : "";
    return `- ${shown.name} [${shown.kind}] id: ${shown.id}${snippet}`;
  });
  if (hits.length > SEARCH_RESULTS) lines.push(`(${hits.length - SEARCH_RESULTS} more; narrow the search)`);
  return lines.join("\n");
}

function trackerRowsInput(input: Record<string, unknown>): Record<string, unknown>[] {
  const rows = input.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.some((row) => typeof row !== "object" || row === null)) throw new ToolInputError("rows must be a list of rows");
  return rows as Record<string, unknown>[];
}

function cellsOf(row: Record<string, unknown>): Record<string, string> {
  const cells = row.cells;
  if (typeof cells !== "object" || cells === null || Array.isArray(cells) || Object.values(cells).some((value) => typeof value !== "string")) throw new ToolInputError("cells must map column ids to text");
  return cells as Record<string, string>;
}

function importanceOf(input: Record<string, unknown>): number | undefined {
  const value = input.importance;
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 10) throw new ToolInputError("importance must be a whole number from 1 to 10");
  return value as number;
}

/** A task's estimated cost, or that it's unknown; an amount wins over unknown. */
function costOf(input: Record<string, unknown>): { estimatedCost?: number; costUnknown?: boolean } {
  const { estimated_cost: amount, cost_unknown: unknown } = input;
  if (amount !== undefined && amount !== null && (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)) throw new ToolInputError("estimated_cost must be a number of dollars, 0 or more");
  if (unknown !== undefined && unknown !== null && typeof unknown !== "boolean") throw new ToolInputError("cost_unknown must be true or false");
  if (typeof amount === "number") return { estimatedCost: amount };
  return unknown ? { costUnknown: true } : {};
}

/** A text field update_task may clear with null (or blank). */
function clearableText(input: Record<string, unknown>, name: string): string | null | undefined {
  return input[name] === null || input[name] === "" ? null : stringField(input, name);
}

/** A number of dollars update_task may clear with null. */
function clearableCost(input: Record<string, unknown>, name: string): number | null | undefined {
  const value = input[name];
  if (value === undefined || value === null) return value as null | undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new ToolInputError(`${name} must be a number of dollars, 0 or more`);
  return value;
}

/** update_task's changes, checked. */
function taskChangesOf(input: Record<string, unknown>): TaskChanges {
  const deadline = clearableText(input, "deadline");
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new ToolInputError("deadline must be YYYY-MM-DD");
  const status = stringField(input, "status");
  if (status && !(TASK_STATUSES as readonly string[]).includes(status)) throw new ToolInputError(`status must be one of ${TASK_STATUSES.join(", ")}`);
  if (input.cost_unknown !== undefined && typeof input.cost_unknown !== "boolean") throw new ToolInputError("cost_unknown must be true or false");
  if (input.name !== undefined && !stringField(input, "name")) throw new ToolInputError("name can't be blank");
  return {
    name: stringField(input, "name"),
    description: clearableText(input, "description"),
    deadline,
    importance: input.importance === null ? null : importanceOf(input),
    status: status as TaskStatus | undefined,
    assigneeEmail: clearableText(input, "assignee_email"),
    involvedEmails: textList(input, "involved_emails"),
    estimatedCost: clearableCost(input, "estimated_cost"),
    actualCost: clearableCost(input, "actual_cost"),
    costUnknown: input.cost_unknown as boolean | undefined,
    deskId: clearableText(input, "desk_id"),
    programId: clearableText(input, "program_id"),
    waitsOn: textList(input, "waits_on"),
  };
}

/** An optional list of text, such as the tasks a task waits on or the emails of those Involved. */
function textList(input: Record<string, unknown>, name: string): string[] | undefined {
  const value = input[name];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((each) => typeof each !== "string" || !each.trim())) throw new ToolInputError(`${name} must be a list of text`);
  return value as string[];
}

/**
 * What a proposal looks up before it's shown, with the call to keep for Do
 * it: update_task's task by its name now and its changes in words, with
 * what it waits on found by name (kept as ids); add_task's assignee by
 * name, or that it's unassigned. A wrong id, email or name goes back to
 * the model at once. Other tools show the call's own words.
 */
async function proposalFields(
  tools: ToolContext,
  space: Space,
  role: ProjectRole,
  name: string,
  input: Record<string, unknown>,
): Promise<{ fields?: StoredAction["fields"]; input: Record<string, unknown> }> {
  if (name === "add_task") {
    const plannedIds = tools.actions.flatMap((action) => action.plannedId ?? []);
    const fields = await proposedTaskAssignee(space, tools.askedBy, { projectId: stringField(input, "project_id"), assigneeEmail: stringField(input, "assignee_email") }, plannedIds);
    return { fields, input };
  }
  if (name !== "update_task") return { input };
  const known = space === tools.space ? tools.context.projects : undefined;
  const change = await proposedTaskChange(space, tools.askedBy, role, stringField(input, "task_id", true)!, taskChangesOf(input), known);
  return { fields: { name: change.name, changes: change.summary }, input: change.changes.waitsOn ? { ...input, waits_on: change.changes.waitsOn } : input };
}

/** Each changing tool, run once the person who asked confirms it; `id` is the one promised when it was proposed. */
const ACTIONS: Record<string, (tools: ToolContext, input: Record<string, unknown>, id?: string) => Promise<string>> = {
  save_context: (tools, input) => saveContext(tools, stringField(input, "text", true)!),
  async add_task(tools, input) {
    const deadline = stringField(input, "deadline");
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new ToolInputError("deadline must be YYYY-MM-DD");
    const name = stringField(input, "name", true)!;
    const taskId = await addTask(tools, {
      name,
      description: stringField(input, "description"),
      deadline,
      importance: importanceOf(input),
      assigneeEmail: stringField(input, "assignee_email"),
      ...costOf(input),
      projectId: stringField(input, "project_id"),
      trackerRowId: stringField(input, "tracker_row_id"),
    });
    return `Added the task "${name}" (id ${taskId}).`;
  },
  update_task: (tools, input) => changeTask(tools, stringField(input, "task_id", true)!, taskChangesOf(input)),
  async add_project(tools, input, id) {
    const name = stringField(input, "name", true)!;
    return `Made the Project "${name}". Its project_id is ${await addProject(tools, name, id)}.`;
  },
  async add_note(tools, input) {
    const name = stringField(input, "name", true)!;
    await addNote(tools, { name, body: stringField(input, "body", true)!, folderId: stringField(input, "folder_id") });
    return `Saved the note "${name}".`;
  },
  async add_folder(tools, input, id) {
    const name = stringField(input, "name", true)!;
    return `Made the folder "${name}". Its folder_id is ${await addFolder(tools, { name, parentId: stringField(input, "parent_folder_id") }, id)}.`;
  },
  async move_document(tools, input) {
    return `Moved it into ${await moveDocument(tools, { id: stringField(input, "id", true)!, folderId: stringField(input, "folder_id") })}.`;
  },
  async unzip_file(tools, input) {
    const { folderId, folderName, files } = await unzipDocument(tools, { id: stringField(input, "id", true)!, folderId: stringField(input, "folder_id") });
    return `Unzipped ${files} file${files === 1 ? "" : "s"} into the folder "${folderName}" (folder_id ${folderId}).`;
  },
  read_task: (tools, input) => readTask(tools, stringField(input, "task_id", true)!),
  read_tracker: (tools, input) => readTracker(tools, stringField(input, "project_id")),
  add_tracker_rows: (tools, input) =>
    addTrackerRows(
      tools,
      stringField(input, "project_id"),
      trackerRowsInput(input).map((row): NewRow => ({ tab: stringField(row, "tab", true)!, ledBy: stringField(row, "led_by"), cells: cellsOf(row) })),
    ),
  update_tracker_rows: (tools, input) =>
    updateTrackerRows(
      tools,
      stringField(input, "project_id"),
      trackerRowsInput(input).map((row) => ({ rowId: stringField(row, "row_id", true)!, cells: cellsOf(row) })),
    ),
  import_tracker: (tools, input) => importTracker(tools, stringField(input, "project_id"), stringField(input, "document_id", true)!),
  write_report: writeReport,
  attach_report: attachReport,
  record_gaps: recordGapsTool,
};

/**
 * The tools a space's manager has: Home's work across every space
 * (HOME.md), an Area's across what's filed under it (AREAS.md), and a
 * desk's manager can write reports too (DESKS.md).
 */
export function toolsFor(space: Space, desk?: DeskRef): Anthropic.Tool[] {
  if (space.kind === "home" || space.kind === "area") return reachingTools(space.kind, MANAGER_TOOLS);
  return withDeskTools(MANAGER_TOOLS, desk);
}

/** A desk's manager's tools on top of `tools`; a gap check only reads and records its findings. */
export function withDeskTools(tools: Anthropic.Tool[], desk?: DeskRef): Anthropic.Tool[] {
  if (!desk) return tools;
  return desk.gapCheck ? GAP_CHECK_TOOLS(tools.filter((tool) => READ_ONLY_TOOLS.has(tool.name))) : [...tools, ...DESK_TOOLS];
}

/**
 * The tools that only read. Every other tool call is a change, which waits
 * on the reply for the person who asked to confirm it (AI-MANAGER.md,
 * Confirming changes), in every space.
 */
const READ_ONLY_TOOLS = new Set(["open_space", "read_document", "search_documents", "read_tracker", "read_task"]);
/** Tools that run at once though they write: a gap check's findings aren't a change to the space (DESKS.md). */
const RUNS_AT_ONCE = new Set([...READ_ONLY_TOOLS, "record_gaps"]);

/** Changes that make something later changes can be put into: each is promised its id when proposed. */
const PROMISING_TOOLS = new Set(["add_project", "add_folder", "write_report"]);

/**
 * A field the tool's schema requires that the call left out, as the error
 * the model gets back: checked before proposing, so a change the person
 * confirms isn't missing something the model could have filled in.
 */
function missingField(space: Space, name: string, input: Record<string, unknown>, desk?: DeskRef): string | undefined {
  const required = (toolsFor(space, desk).find((tool) => tool.name === name)?.input_schema.required ?? []) as string[];
  const missing = required.find((field) => input[field] === undefined || input[field] === "");
  return missing && `${missing} is required`;
}

const promisedId = (name: string): { plannedId?: string } => (PROMISING_TOOLS.has(name) ? { plannedId: randomUUID() } : {});

/**
 * A Home or Area tool: its own (making Areas, projects and Workspaces), or
 * a space tool run in the space it names, as that space's manager would,
 * its actions recorded with where they were done. Every change waits for
 * the person's OK unless `approved` says they gave it, with the id a new
 * space or folder was promised.
 */
export async function runHomeTool(tools: ToolContext, name: string, given: Record<string, unknown>, approved?: { id?: string }): Promise<ToolContent> {
  // An Area's new projects are filed under it.
  const input = tools.space.kind === "area" && name === "add_personal_project" ? { ...given, area_id: tools.space.id } : given;
  if (tools.space.kind === "area" && !toolsFor(tools.space).some((tool) => tool.name === name)) throw new ToolInputError(`An Area's manager has no ${name} tool`);
  if (!approved) {
    const missing = missingField(tools.space, name, input);
    if (missing) throw new ToolInputError(missing);
  }
  if (CREATING_TOOLS.has(name)) {
    if (!approved) return propose(tools, name, input, { plannedId: randomUUID(), ...(name === "add_project" ? await workspaceNamed(tools, input) : {}) });
    const id = approved.id ?? randomUUID();
    if (name === "add_area") return addArea(tools, input, id);
    if (name === "add_personal_project") return addPersonalProject(tools, input, id);
    if (name === "add_workspace") return addWorkspace(tools, input, id);
    return addWorkspaceProject(tools, input, id);
  }
  const readOnly = READ_ONLY_TOOLS.has(name);
  const planned = plannedSpace(tools, input);
  if (planned) return readOnly ? "That's waiting for the person's OK, so it's empty for now." : propose(tools, name, input, { ...planned, ...promisedId(name) });
  const { space, role } = await namedSpace(tools.space, input);
  const elsewhere = space !== tools.space;
  const where = elsewhere ? `${space.kind}:${space.id}` : undefined;
  const whereName = elsewhere ? await nameOf(space) : undefined;
  if (!readOnly && !approved) {
    const proposal = await proposalFields(tools, space, role, name, input);
    return propose(tools, name, proposal.input, { where, whereName, ...promisedId(name), fields: proposal.fields });
  }
  const inSpace: ToolContext = { ...tools, space, role, context: elsewhere ? await spaceContext(space, new Date().toISOString().slice(0, 10), [tools.askedBy]) : tools.context, actions: [] };
  if (name === "open_space") return inSpace.context.text;
  const { space: _named, ...rest } = input;
  const result = await runSpaceTool(inSpace, { id: name, name, input: rest }, approved?.id);
  tools.actions.push(...inSpace.actions.map((action) => (where ? { ...action, where, whereName } : action)));
  if (result.is_error) throw new ToolInputError(typeof result.content === "string" ? result.content : "That didn't work");
  return result.content ?? "";
}

/** The Workspace a new Project goes in: a proposed one, or one the person can add Projects to. */
async function workspaceNamed(tools: ToolContext, input: Record<string, unknown>): Promise<{ where: string; whereName?: string }> {
  const planned = plannedSpace(tools, input);
  if (planned) return planned;
  const { space: workspace } = await namedSpace(tools.space, { space: `workspace:${stringField(input, "workspace_id", true)}` });
  return { where: `workspace:${workspace.id}`, whereName: await nameOf(workspace) };
}

/**
 * Runs one tool call as the model asked for it: a read at once, a change
 * as a proposal for the person who asked to confirm. A bad input comes
 * back as an error result the model can correct.
 */
export async function runTool(tools: ToolContext, call: Pick<Anthropic.ToolUseBlock, "id" | "name" | "input">): Promise<Anthropic.ToolResultBlockParam> {
  if (!reaches(tools.space)) {
    const { desk } = tools.context;
    const deskTool = DESK_TOOLS.some((tool) => tool.name === call.name);
    if (deskTool && !desk) return { type: "tool_result", tool_use_id: call.id, content: `${call.name} works only in a desk's chat`, is_error: true };
    // A desk tool remembers its desk, for when it's confirmed; attaching names its task for the person.
    const input: Record<string, unknown> = { ...((call.input ?? {}) as Record<string, unknown>), ...(deskTool && { desk_id: desk!.id }) };
    if (call.name === "attach_report") input.name = await deskTaskName(tools, input);
    if (!(call.name in ACTIONS) || RUNS_AT_ONCE.has(call.name)) return runSpaceTool(tools, call);
    const missing = missingField(tools.space, call.name, input, desk);
    if (missing) return { type: "tool_result", tool_use_id: call.id, content: missing, is_error: true };
    try {
      const proposal = await proposalFields(tools, tools.space, tools.role, call.name, input);
      return { type: "tool_result", tool_use_id: call.id, content: propose(tools, call.name, proposal.input, { ...promisedId(call.name), fields: proposal.fields }) };
    } catch (error) {
      if (!(error instanceof ToolInputError)) throw error;
      return { type: "tool_result", tool_use_id: call.id, content: error.message, is_error: true };
    }
  }
  try {
    return { type: "tool_result", tool_use_id: call.id, content: await runHomeTool(tools, call.name, (call.input ?? {}) as Record<string, unknown>) };
  } catch (error) {
    if (!(error instanceof ToolInputError)) throw error;
    return { type: "tool_result", tool_use_id: call.id, content: error.message, is_error: true };
  }
}

/**
 * Runs a change the person confirmed, with the id it was promised: Home's
 * and an Area's through their own tools, any other space's in place. The
 * Claude connector runs its calls this way too: the person's own Claude
 * asks them before each one. A refusal comes back as a ToolInputError, in
 * words the person can read.
 */
export async function runConfirmed(tools: ToolContext, name: string, input: Record<string, unknown>, id?: string): Promise<ToolContent> {
  if (reaches(tools.space)) return runHomeTool(tools, name, input, { id });
  const result = await runSpaceTool(tools, { id: name, name, input }, id);
  if (result.is_error) throw new ToolInputError(typeof result.content === "string" ? result.content : "That didn't work");
  return result.content ?? "";
}

/** A space manager's own tool call, in its space, now. */
async function runSpaceTool(tools: ToolContext, call: Pick<Anthropic.ToolUseBlock, "id" | "name" | "input">, id?: string): Promise<Anthropic.ToolResultBlockParam> {
  const input = (call.input ?? {}) as Record<string, unknown>;
  try {
    const content: ToolContent =
      call.name === "read_document"
        ? await readDocument(tools, stringField(input, "id", true)!)
        : call.name === "search_documents"
          ? await searchDocuments(tools, stringField(input, "query", true)!)
          : call.name in ACTIONS
            ? await ACTIONS[call.name](tools, input, id)
            : `There's no tool called ${call.name}.`;
    return { type: "tool_result", tool_use_id: call.id, content };
  } catch (error) {
    if (!(error instanceof ToolInputError)) throw error;
    return { type: "tool_result", tool_use_id: call.id, content: error.message, is_error: true };
  }
}

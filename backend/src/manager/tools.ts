import type Anthropic from "@anthropic-ai/sdk";
import mammoth from "mammoth";
import { TableItem, updateItem } from "../db/client";
import { type Proposal, proposalIndexOf, proposedProjectId } from "../lib/chats";
import { driveItems, toDriveItem } from "../lib/drive";
import type { Space } from "../lib/spaces";
import { fileKey, readFile } from "../storage/files";
import type { SpaceContext } from "./context";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEXT_TYPE = /^(text\/|application\/(json|xml|csv))/;
// What one tool result may carry, kept well inside the request limits.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_TEXT_CHARS = 200_000;
// A Word file's text is kept on its item once extracted; DynamoDB items cap at 400 KB.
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
    name: "propose_task",
    description:
      "Suggests a new task. Nothing is added until someone on the space confirms it, so say in your reply what you proposed. Use for action items, follow-ups and anything the user asks to have tracked.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Short, starting with a verb." },
        description: { type: "string" },
        deadline: { type: "string", description: "YYYY-MM-DD, only if there's a real date." },
        importance: { type: "integer", minimum: 1, maximum: 10, description: "1 is most important." },
        assignee_email: { type: "string", description: "Shared spaces only: one of the space's people." },
        project_id: { type: "string", description: "Workspaces only (required there): the Project the task goes into, or the project_id propose_project gave for a new one." },
      },
      required: ["name"],
    },
  },
  {
    name: "propose_project",
    description:
      "Workspaces only: suggests a new Project in the Workspace, for a piece of work the conversation names that none of its Projects covers. Nothing is made until someone confirms it. It returns a project_id to give propose_task, so the Project's first tasks can be proposed with it.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string", description: "Short, like the Workspace's other Projects' names." } },
      required: ["name"],
    },
  },
  {
    name: "propose_note",
    description: "Suggests a new Markdown note in the space's Documents, such as a summary or meeting notes. Nothing is saved until someone confirms it.",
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
];

/** What a tool run needs, and the proposals the reply collects. */
export interface ToolContext {
  space: Space;
  context: SpaceContext;
  proposals: Proposal[];
  /** Whether the model reads PDFs itself (Claude does; the local model doesn't yet). */
  readsPdfs: boolean;
}

type ToolContent = Anthropic.ToolResultBlockParam["content"];

class ToolInputError extends Error {}

function stringField(input: Record<string, unknown>, name: string, required = false): string | undefined {
  const value = input[name];
  if (value === undefined || value === null || value === "") {
    if (required) throw new ToolInputError(`${name} is required`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`${name} must be text`);
  return value.trim();
}

/** A Word file's text, extracted once and kept on its item, and whether it was cut to fit. */
async function wordText(space: Space, item: TableItem): Promise<{ text: string; truncated: boolean }> {
  if (typeof item.extract === "string") return { text: item.extract, truncated: item.extractTruncated === true };
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(await readFile(fileKey(space.drive.items.idOf(item)))) });
  let text = value;
  while (Buffer.byteLength(text) > MAX_EXTRACT_BYTES) text = text.slice(0, Math.floor(text.length * 0.9));
  const truncated = text.length < value.length;
  await updateItem(space.pk, item.sk, { extract: text, extractTruncated: truncated });
  return { text, truncated };
}

async function readDocument(tools: ToolContext, id: string): Promise<ToolContent> {
  const { drive } = tools.space;
  const all = await driveItems(drive);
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
    if (!tools.readsPdfs) return `"${name}" is a PDF, which the local model can't read yet; only its name is known.`;
    if (size > MAX_PDF_BYTES) return `"${name}" is too large a PDF to read (over 20 MB).`;
    const data = Buffer.from(await readFile(fileKey(id))).toString("base64");
    return [
      { type: "text", text: `PDF "${name}":` },
      { type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: name },
    ];
  }
  if (mimeType === WORD_TYPE) {
    const { text, truncated } = await wordText(tools.space, item);
    return `Word file "${name}"${truncated ? " (only its first part)" : ""}:\n\n${text}`;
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

function proposeTask(tools: ToolContext, input: Record<string, unknown>): string {
  const fields: Record<string, unknown> = { name: stringField(input, "name", true) };
  const description = stringField(input, "description");
  if (description) fields.description = description;
  const deadline = stringField(input, "deadline");
  if (deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new ToolInputError("deadline must be YYYY-MM-DD");
    fields.deadline = deadline;
  }
  if (input.importance !== undefined) {
    if (!Number.isInteger(input.importance) || (input.importance as number) < 1 || (input.importance as number) > 10) throw new ToolInputError("importance must be a whole number from 1 to 10");
    fields.importance = input.importance;
  }
  const assigneeEmail = stringField(input, "assignee_email");
  if (assigneeEmail) {
    if (tools.space.ownerId) throw new ToolInputError("Tasks in a personal space have no assignee");
    if (!tools.context.people.some((person) => person.email?.toLowerCase() === assigneeEmail.toLowerCase())) throw new ToolInputError(`${assigneeEmail} isn't one of the space's people`);
    fields.assigneeEmail = assigneeEmail;
  }
  if (tools.space.kind === "workspace") {
    const projectId = stringField(input, "project_id", true)!;
    const proposed = proposalIndexOf(projectId);
    const known = proposed === null ? tools.context.projects.some((project) => project.id === projectId) : tools.proposals[proposed]?.kind === "project";
    if (!known) throw new ToolInputError("project_id must be one of the Workspace's Projects, or one propose_project gave");
    fields.projectId = projectId;
  }
  tools.proposals.push({ kind: "task", fields, status: "proposed" });
  return `Proposed the task "${fields.name}". It's added once someone confirms it.`;
}

function proposeProject(tools: ToolContext, input: Record<string, unknown>): string {
  if (tools.space.kind !== "workspace") throw new ToolInputError("Only a Workspace can have new Projects proposed");
  const name = stringField(input, "name", true)!;
  if (tools.context.projects.some((project) => project.name.toLowerCase() === name.toLowerCase())) throw new ToolInputError(`The Workspace already has a Project called ${name}`);
  tools.proposals.push({ kind: "project", fields: { name }, status: "proposed" });
  const projectId = proposedProjectId(tools.proposals.length - 1);
  return `Proposed the Project "${name}". It's made once someone confirms it. Its project_id for propose_task is ${projectId}.`;
}

function proposeNote(tools: ToolContext, input: Record<string, unknown>): string {
  const fields: Record<string, unknown> = { name: stringField(input, "name", true), body: stringField(input, "body", true) };
  const folderId = stringField(input, "folder_id");
  if (folderId) fields.folderId = folderId;
  tools.proposals.push({ kind: "note", fields, status: "proposed" });
  return `Proposed the note "${fields.name}". It's saved once someone confirms it.`;
}

/** Runs one tool call; a bad input comes back as an error result the model can correct. */
export async function runTool(tools: ToolContext, call: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
  const input = (call.input ?? {}) as Record<string, unknown>;
  try {
    const content: ToolContent =
      call.name === "read_document"
        ? await readDocument(tools, stringField(input, "id", true)!)
        : call.name === "search_documents"
          ? await searchDocuments(tools, stringField(input, "query", true)!)
          : call.name === "propose_task"
            ? proposeTask(tools, input)
            : call.name === "propose_project"
              ? proposeProject(tools, input)
              : call.name === "propose_note"
                ? proposeNote(tools, input)
                : `There's no tool called ${call.name}.`;
    return { type: "tool_result", tool_use_id: call.id, content };
  } catch (error) {
    if (!(error instanceof ToolInputError)) throw error;
    return { type: "tool_result", tool_use_id: call.id, content: error.message, is_error: true };
  }
}
